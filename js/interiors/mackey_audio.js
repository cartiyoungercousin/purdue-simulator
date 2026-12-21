// Mackey Arena sound: a full arena mix synthesized in WebAudio (nothing is sampled), routed into ctx.audio.sfx so the
// game's volume / mute setting applies.
//  * Room: an arena impulse response (early reflections off the bowl + a ~2.4 s dark tail under the dome) on a
//    ConvolverNode; every source has a distance-dependent dry / reverb balance and stereo position from the camera.
//  * Crowd: real "voices" rendered once in OfflineAudioContexts with formant-filtered glottal oscillators:
//    a murmur loop (thousands of conversations), a cheer loop (shouts, "woo"s, finger whistles), a boo loop,
//    an "ohhh" groan, and chant syllables (DE-FENSE, LET'S GO BOIL-ERS, BOIL-ER UP, AIR-BALL, HEY) sung by ~50 voices;
//    plus applause and bleacher-stomp loops generated directly. Levels follow the excitement the director sets.
//  * Court: dribbles on hardwood, sneaker squeaks, rim (modal), backboard, net swish, officials' pea whistles,
//    the arena horn, PA chimes and an announcer (formant voice through a PA horn + slap-back echo).
//  * Purdue pep band (original compositions, no copyrighted tunes): a march, a rock groove, a "HEY!" fanfare,
//    drumline cadence and brass stingers - synthesized brass section, sousaphones and drums, scheduled ahead on the
//    audio clock from the band's seats.
// Outside the building the whole mix is low-passed and attenuated with distance; far away it is silent and the loops
// are stopped.
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function nm(s) { const m = /^([A-G])([b#]?)(-?\d)$/.exec(s); return m ? 12 * (+m[3] + 1) + NOTE[m[1]] + (m[2] === 'b' ? -1 : m[2] === '#' ? 1 : 0) : null; }
function seq(str, start = 0) {
  const out = []; let b = start;
  for (const tok of str.trim().split(/\s+/)) { if (tok === '|') continue; const [n, d] = tok.split('/'); const dur = parseFloat(d); if (n !== 'R') out.push([b, dur, nm(n)]); b += dur; }
  return { notes: out, end: b };
}
let _s = 77; const R = () => { _s = (_s * 1664525 + 1013904223) >>> 0; return _s / 4294967296; };

// ------------------------------------------------------------------------------------------------ voices (offline)
const VOW = { a: [730, 1090, 2440], e: [530, 1840, 2480], i: [270, 2290, 3010], o: [570, 840, 2410], u: [300, 870, 2240], ae: [660, 1720, 2410], er: [490, 1350, 1690], uh: [640, 1190, 2390] };
const VK = Object.keys(VOW);
function glottal(c, roll) { const n = 48, re = new Float32Array(n + 1), im = new Float32Array(n + 1); for (let k = 1; k <= n; k++) im[k] = Math.pow(k, -roll) * (k % 2 ? 1 : 0.85); return c.createPeriodicWave(re, im, { disableNormalization: false }); }
function voice(c, dest, { wave, fem, pan = 0, gain = 1 }) {
  const osc = c.createOscillator(); osc.setPeriodicWave(wave);
  const env = c.createGain(); env.gain.value = 0;
  const p = c.createStereoPanner(); p.pan.value = pan;
  const F = [0, 1, 2].map((k) => {
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = [4.5, 7, 8][k];
    const g = c.createGain(); g.gain.value = [1, 0.7, 0.32][k] * gain * [1, 3, 5][k];
    osc.connect(f); f.connect(g); g.connect(env); return f;
  });
  env.connect(p); p.connect(dest);
  return { osc, env, F, fs: fem ? 1.17 : 1 };
}
function vowelAt(v, t, vw, tc = 0.03) { const fv = VOW[vw]; v.F.forEach((f, k) => f.frequency.setTargetAtTime(fv[k] * v.fs, t, tc)); }
function vowelSet(v, t, vw) { const fv = VOW[vw]; v.F.forEach((f, k) => f.frequency.setValueAtTime(fv[k] * v.fs, t)); }
function noiseBuf(c, sec, kind = 'white') {
  const n = Math.floor(c.sampleRate * sec), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, last = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'pink') { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16; }
    else if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    else d[i] = w;
  }
  return b;
}
// make a rendered buffer (dur + 1 s) loop seamlessly: cross-fade the extra second onto the start
function loopify(buf, dur) {
  const sr = buf.sampleRate, N = Math.floor(dur * sr), X = Math.min(buf.length - N, sr);
  const out = new AudioBuffer({ length: N, numberOfChannels: buf.numberOfChannels, sampleRate: sr });
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const a = buf.getChannelData(ch), o = out.getChannelData(ch);
    o.set(a.subarray(0, N));
    for (let i = 0; i < X; i++) { const k = i / X; o[i] = a[i] * Math.sin(k * Math.PI / 2) + a[N + i] * Math.cos(k * Math.PI / 2); }
  }
  return out;
}
const SR = 24000;
async function renderBabble(dur = 7, n = 56) {
  const c = new OfflineAudioContext(2, Math.ceil((dur + 1) * SR), SR);
  const wave = glottal(c, 1.45), bus = c.createGain(); bus.gain.value = 1.6 / Math.sqrt(n);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400; bus.connect(lp); lp.connect(c.destination);
  for (let v = 0; v < n; v++) {
    const fem = R() < 0.45, f0 = fem ? 180 + R() * 70 : 95 + R() * 45;
    const V = voice(c, bus, { wave, fem, pan: (R() * 2 - 1) * 0.95, gain: 0.5 + R() * 0.5 });
    V.osc.frequency.setValueAtTime(f0, 0);
    let t = R() * 0.8;
    while (t < dur + 1) {
      const ns = 3 + Math.floor(R() * 8); let pf = f0 * (1.05 + R() * 0.18);
      for (let s = 0; s < ns && t < dur + 1; s++) {
        const L = 0.1 + R() * 0.17, a = 0.3 + R() * 0.7;
        V.osc.frequency.setTargetAtTime(pf * (0.94 + R() * 0.14), t, 0.03);
        vowelAt(V, t, VK[Math.floor(R() * VK.length)], 0.025);
        V.env.gain.setTargetAtTime(a, t, 0.015); V.env.gain.setTargetAtTime(a * 0.12, t + L * 0.72, 0.02);
        t += L; pf *= 0.975;
      }
      V.env.gain.setTargetAtTime(0, t, 0.03);
      t += 0.12 + R() * 0.9;
    }
    V.osc.start(0);
  }
  return loopify(await c.startRendering(), dur);
}
async function renderCheer(dur = 6, n = 60) {
  const c = new OfflineAudioContext(2, Math.ceil((dur + 1) * SR), SR);
  const wave = glottal(c, 0.95), bus = c.createGain(); bus.gain.value = 1.5 / Math.sqrt(n);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200; bus.connect(lp); lp.connect(c.destination);
  const SH = [['u', 'o', 'u'], ['e', 'ae', 'a'], ['a', 'a', 'a'], ['o', 'a', 'a'], ['e', 'i', 'i'], ['u', 'u', 'u']];
  for (let v = 0; v < n; v++) {
    const fem = R() < 0.45, f0 = fem ? 310 + R() * 220 : 165 + R() * 150;
    const V = voice(c, bus, { wave, fem, pan: (R() * 2 - 1) * 0.95, gain: 0.5 + R() * 0.5 });
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 4.5 + R() * 3; lg.gain.value = f0 * (0.015 + R() * 0.025); lfo.connect(lg); lg.connect(V.osc.frequency); lfo.start(0);
    V.osc.frequency.setValueAtTime(f0, 0);
    let t = R() * 0.6;
    while (t < dur + 1) {
      const L = 0.45 + R() * 1.7, sh = SH[Math.floor(R() * SH.length)], f = f0 * (0.9 + R() * 0.25), a = 0.45 + R() * 0.55;
      V.osc.frequency.setValueAtTime(f * 0.82, t); V.osc.frequency.linearRampToValueAtTime(f * 1.1, t + 0.18); V.osc.frequency.linearRampToValueAtTime(f * (R() < 0.5 ? 0.92 : 1.18), t + L);
      vowelSet(V, t, sh[0]); vowelAt(V, t + L * 0.25, sh[1], 0.06); vowelAt(V, t + L * 0.65, sh[2], 0.08);
      V.env.gain.setTargetAtTime(a, t, 0.04); V.env.gain.setTargetAtTime(0, t + L * 0.9, 0.06);
      t += L + R() * 0.5;
    }
    V.osc.start(0);
  }
  // finger whistles and a hiss of breath / applause texture
  for (let w = 0; w < 7; w++) {
    const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.type = 'sine'; p.pan.value = R() * 2 - 1; g.gain.value = 0;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 6 + R() * 5; lg.gain.value = 40 + R() * 60; lfo.connect(lg); lg.connect(o.frequency); lfo.start(0);
    let t = R() * 2;
    while (t < dur + 1) { const f = 2000 + R() * 1300, L = 0.3 + R() * 0.9; o.frequency.setValueAtTime(f * 0.8, t); o.frequency.linearRampToValueAtTime(f, t + 0.12); o.frequency.linearRampToValueAtTime(f * (R() < 0.5 ? 0.85 : 1.05), t + L); g.gain.setTargetAtTime(0.05 + R() * 0.05, t, 0.02); g.gain.setTargetAtTime(0, t + L, 0.04); t += L + 0.5 + R() * 2.5; }
    o.connect(g); g.connect(p); p.connect(c.destination); o.start(0);
  }
  const nz = c.createBufferSource(); nz.buffer = noiseBuf(c, dur + 1, 'pink'); const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1300; nf.Q.value = 0.5; const ng = c.createGain(); ng.gain.value = 0.35;
  nz.connect(nf); nf.connect(ng); ng.connect(c.destination); nz.start(0);
  return loopify(await c.startRendering(), dur);
}
async function renderBoo(dur = 5, n = 50) {
  const c = new OfflineAudioContext(2, Math.ceil((dur + 1) * SR), SR);
  const wave = glottal(c, 1.2), bus = c.createGain(); bus.gain.value = 1.7 / Math.sqrt(n);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200; bus.connect(lp); lp.connect(c.destination);
  for (let v = 0; v < n; v++) {
    const fem = R() < 0.4, f0 = fem ? 195 + R() * 70 : 100 + R() * 60;
    const V = voice(c, bus, { wave, fem, pan: (R() * 2 - 1) * 0.95 });
    let t = R() * 0.5;
    while (t < dur + 1) {
      const L = 1.0 + R() * 2.2, f = f0 * (0.95 + R() * 0.12);
      V.osc.frequency.setValueAtTime(f * 1.06, t); V.osc.frequency.linearRampToValueAtTime(f * 0.88, t + L);
      vowelSet(V, t, R() < 0.8 ? 'u' : 'o');
      V.env.gain.setTargetAtTime(0.5 + R() * 0.5, t, 0.15); V.env.gain.setTargetAtTime(0, t + L * 0.92, 0.1);
      t += L + R() * 0.4;
    }
    V.osc.start(0);
  }
  return loopify(await c.startRendering(), dur);
}
async function renderGroan(n = 50) {
  const dur = 2.6, c = new OfflineAudioContext(2, Math.ceil(dur * SR), SR);
  const wave = glottal(c, 1.1), bus = c.createGain(); bus.gain.value = 1.8 / Math.sqrt(n); bus.connect(c.destination);
  for (let v = 0; v < n; v++) {
    const fem = R() < 0.45, f = fem ? 300 + R() * 120 : 170 + R() * 80, t = R() * 0.15;
    const V = voice(c, bus, { wave, fem, pan: (R() * 2 - 1) * 0.95 });
    V.osc.frequency.setValueAtTime(f * 1.15, t); V.osc.frequency.linearRampToValueAtTime(f * 0.78, t + 1.9);
    vowelSet(V, 0, 'o'); vowelAt(V, t + 1.0, 'u', 0.3);
    V.env.gain.setValueAtTime(0, t); V.env.gain.linearRampToValueAtTime(0.6 + R() * 0.4, t + 0.18); V.env.gain.setTargetAtTime(0, t + 1.5, 0.3);
    V.osc.start(0);
  }
  return c.startRendering();
}
// chant syllables: [vowel, seconds] sequence, consonant noise before / after, pitch factor
const SYL = {
  de: { v: [['i', 0.2]], pre: 'd', f: 1.0 }, fense: { v: [['e', 0.3]], pre: 'f', post: 's', f: 0.9 },
  lets: { v: [['e', 0.17]], post: 's', f: 1.0 }, go: { v: [['o', 0.34]], pre: 'd', f: 1.0 },
  boi: { v: [['o', 0.11], ['i', 0.15]], pre: 'd', f: 1.06 }, lers: { v: [['er', 0.28]], post: 's', f: 0.94 },
  up: { v: [['uh', 0.24]], post: 'd', f: 1.12 }, air: { v: [['e', 0.16], ['er', 0.3]], f: 1.12 },
  ball: { v: [['a', 0.14], ['o', 0.36]], pre: 'd', f: 0.89 }, hey: { v: [['e', 0.12], ['i', 0.12]], pre: 'h', f: 1.18 },
};
async function renderSyl(name, n = 52) {
  const S = SYL[name], len = S.v.reduce((a, [, d]) => a + d, 0), dur = len + 0.45;
  const c = new OfflineAudioContext(2, Math.ceil(dur * SR), SR);
  const wave = glottal(c, 0.95), bus = c.createGain(); bus.gain.value = 2.2 / Math.sqrt(n);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5000; bus.connect(lp); lp.connect(c.destination);
  for (let v = 0; v < n; v++) {
    const fem = R() < 0.45, f = (fem ? 330 + R() * 90 : 190 + R() * 60) * S.f, t0 = 0.05 + R() * 0.07;
    const V = voice(c, bus, { wave, fem, pan: (R() * 2 - 1) * 0.95 });
    V.osc.frequency.setValueAtTime(f * 0.94, t0); V.osc.frequency.linearRampToValueAtTime(f, t0 + 0.06);
    let t = t0; vowelSet(V, 0, S.v[0][0]);
    for (const [vw, d] of S.v) { vowelAt(V, t, vw, 0.025); t += d; }
    V.osc.frequency.linearRampToValueAtTime(f * 0.92, t);
    V.env.gain.setValueAtTime(0, t0); V.env.gain.linearRampToValueAtTime(0.6 + R() * 0.4, t0 + 0.025); V.env.gain.setTargetAtTime(0, t - 0.03, 0.03);
    V.osc.start(0); V.osc.stop(dur);
  }
  // consonants: shared noise with crowd-smeared envelopes
  const cons = (kind, at) => {
    const s = c.createBufferSource(); s.buffer = noiseBuf(c, 0.4); const f = c.createBiquadFilter(), g = c.createGain();
    const P = { s: ['highpass', 4200, 0.18, 0.5], f: ['highpass', 1600, 0.1, 0.3], h: ['bandpass', 1200, 0.08, 0.3], d: ['lowpass', 600, 0.04, 0.6] }[kind];
    f.type = P[0]; f.frequency.value = P[1]; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(P[3], at + 0.03); g.gain.setTargetAtTime(0, at + P[2], 0.04);
    s.connect(f); f.connect(g); g.connect(c.destination); s.start(Math.max(0, at - 0.02));
  };
  if (S.pre) cons(S.pre, 0.02);
  if (S.post) cons(S.post, 0.08 + len - 0.02);
  return c.startRendering();
}
// announcer: one formant voice; phrases are syllables [vowel, seconds, pitch, consonant?]
const PHRASES = {
  three: [['o', 0.13, 1.1, 'd'], ['i', 0.12, 1.0], ['a', 0.16, 0.95, 'd'], [null, 0.08], ['o', 0.13, 0.9, 'f'], ['i', 1.25, [1.2, 1.55, 1.1], 'f']],
  score: [['e', 0.14, 1.15, 'd'], ['i', 0.12, 1.05], [null, 0.06], ['a', 0.15, 1.2, 'd'], ['o', 0.13, 1.0], ['uh', 0.42, [1.1, 0.85], 'd']],
  dunk: [['a', 0.14, 1.2, 'd'], ['o', 0.13, 1.1], ['e', 0.14, 1.0, 'd'], [null, 0.05], ['uh', 0.16, 1.3, 'd'], ['a', 0.55, [1.45, 1.0], 's']],
  foul: [['a', 0.2, 1.0, 'f'], ['o', 0.12, 1.0], [null, 0.08], ['uh', 0.12, 1.0, 'd'], ['er', 0.12, 0.98], ['e', 0.12, 0.98, 'd'], ['i', 0.12, 0.96], ['i', 0.3, [0.96, 0.85], 's']],
  timeout: [['i', 0.14, 1.05, 'd'], ['i', 0.12, 1.0, 'd'], ['uh', 0.12, 0.98], [null, 0.06], ['a', 0.24, 1.0, 'd'], ['a', 0.4, [0.98, 0.85], 'd']],
  boilerup: [['o', 0.22, 1.25, 'd'], ['i', 0.2, 1.3], ['er', 0.55, [1.3, 1.15]], [null, 0.35], ['uh', 0.9, [1.55, 1.7, 1.3], 'd']],
  welcome: [['e', 0.14, 1.1, 'd'], ['i', 0.12, 1.15, 'd'], ['ae', 0.14, 1.1], [null, 0.05], ['e', 0.14, 1.0, 'd'], ['uh', 0.12, 0.95], ['e', 0.35, [1.0, 0.8], 's']],
};
async function renderPA(name) {
  const P = PHRASES[name], len = P.reduce((a, s) => a + s[1], 0), dur = len + 0.4;
  const c = new OfflineAudioContext(1, Math.ceil(dur * SR), SR);
  const V = voice(c, c.destination, { wave: glottal(c, 1.05), fem: false, gain: 1.4 });
  const f0 = 108;
  let t = 0.1; V.osc.frequency.setValueAtTime(f0, 0);
  const nz = c.createBufferSource(); nz.buffer = noiseBuf(c, dur); const nf = c.createBiquadFilter(); nf.type = 'highpass'; nf.frequency.value = 2500; const ng = c.createGain(); ng.gain.value = 0;
  nz.connect(nf); nf.connect(ng); ng.connect(c.destination); nz.start(0);
  for (const [vw, d, p, cons] of P) {
    if (!vw) { V.env.gain.setTargetAtTime(0, t, 0.02); t += d; continue; }
    const pp = Array.isArray(p) ? p : [p];
    V.osc.frequency.setTargetAtTime(f0 * pp[0], t, 0.025);
    for (let k = 1; k < pp.length; k++) V.osc.frequency.linearRampToValueAtTime(f0 * pp[k], t + d * k / (pp.length - 1));
    vowelAt(V, t, vw, 0.02);
    if (cons === 's' || cons === 'f') { ng.gain.setTargetAtTime(0.25, t - 0.05, 0.01); ng.gain.setTargetAtTime(0, t, 0.02); }
    V.env.gain.setTargetAtTime(cons === 'd' ? 0.05 : 0.6, t - 0.02, 0.01); V.env.gain.setTargetAtTime(1, t + 0.02, 0.015);
    V.env.gain.setTargetAtTime(0.25, t + d - 0.03, 0.02);
    t += d;
  }
  V.env.gain.setTargetAtTime(0, t, 0.05);
  V.osc.start(0);
  return c.startRendering();
}
// arena impulse response: discrete early reflections off the bowl + a dark, dense ~2.4 s tail under the dome
function arenaIR(ac) {
  const sr = ac.sampleRate, n = Math.floor(sr * 2.9), b = ac.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (const [ts, g] of [[0.011, 0.5], [0.019, 0.35], [0.028, 0.4], [0.037, 0.25], [0.049, 0.3], [0.061, 0.22], [0.078, 0.25], [0.097, 0.16], [0.12, 0.14]]) {
      const i = Math.floor((ts + (ch ? 0.0021 : 0)) * sr); if (i < n) d[i] += g * (Math.random() < 0.5 ? -1 : 1);
    }
    let y = 0;
    for (let i = Math.floor(0.018 * sr); i < n; i++) {
      const t = i / sr, a = 0.85 * Math.exp(-t * 1.6) + 0.12;
      y += a * ((Math.random() * 2 - 1) - y);
      d[i] += y * Math.exp(-t * 6.9 / 2.4) * Math.min(1, (t - 0.018) / 0.05) * 0.55;
    }
  }
  return b;
}
// applause / stomps / claps (generated directly)
function clapLoop(ac, sec = 3, rate = 900) {
  const sr = ac.sampleRate, n = Math.floor(sr * sec), b = ac.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let k = 0; k < sec * rate; k++) {
      const at = Math.floor(Math.random() * n), L = Math.floor(sr * (0.004 + Math.random() * 0.006)), f = 900 + Math.random() * 2000, w = TAU * f / sr, amp = 0.15 + Math.random() * 0.35;
      let y1 = 0, y2 = 0; const rr = 0.96, c1 = 2 * rr * Math.cos(w), c2 = -rr * rr;
      for (let i = 0; i < L * 3; i++) { const x = i < L ? (Math.random() * 2 - 1) * (1 - i / L) : 0; const y = x + c1 * y1 + c2 * y2; y2 = y1; y1 = y; d[(at + i) % n] += y * amp * 0.12; }
    }
  }
  return b;
}
function stompBuf(ac, people = 70) {
  const sr = ac.sampleRate, n = Math.floor(sr * 0.5), b = ac.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let k = 0; k < people; k++) {
      const at = Math.floor((0.01 + Math.random() * 0.05) * sr), f = 45 + Math.random() * 35, amp = 0.4 + Math.random() * 0.6;
      let lp = 0;
      for (let i = 0; at + i < n; i++) { const t = i / sr, e = Math.exp(-t * 22); lp += 0.08 * ((Math.random() * 2 - 1) - lp); d[at + i] += (Math.sin(TAU * f * t) * 0.8 + lp * 2) * e * amp * 0.05; }
    }
  }
  return b;
}
function clapBurst(ac, people = 120) {
  const sr = ac.sampleRate, n = Math.floor(sr * 0.25), b = ac.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let k = 0; k < people; k++) {
      const at = Math.floor((0.005 + Math.random() * 0.045) * sr), L = Math.floor(sr * 0.005), f = 1000 + Math.random() * 1800, w = TAU * f / sr;
      let y1 = 0, y2 = 0; const rr = 0.95, c1 = 2 * rr * Math.cos(w), c2 = -rr * rr;
      for (let i = 0; i < L * 4 && at + i < n; i++) { const x = i < L ? (Math.random() * 2 - 1) * (1 - i / L) : 0; const y = x + c1 * y1 + c2 * y2; y2 = y1; y1 = y; d[at + i] += y * 0.05; }
    }
  }
  return b;
}

// ------------------------------------------------------------------------------------------------ pep band songs
// events: [beat, kind, midi|0, durBeats, vel]; kinds tpt / tbn / tuba (brass), bd / sn / cym / hh / tom / roll, hey (crowd)
const CH = { Bb: [46, 50, 53], Eb: [51, 55, 58], F: [53, 57, 60], Cm: [48, 51, 55], Gm: [55, 58, 62], Ab: [56, 60, 63], Db: [49, 53, 56] };
function march() {
  const ev = [], intro = 4, bpm = 132;
  for (let i = 0; i < 16; i++) ev.push([i * 0.25, 'sn', 0, 0.25, 0.3 + i * 0.04]);
  ev.push([0, 'bd', 0, 1, 0.8], [2, 'bd', 0, 1, 0.8], [3, 'bd', 0, 1, 1]);
  const mel = 'F4/1 Bb4/.5 C5/.5 D5/1 Bb4/1 F5/1.5 D5/.5 Bb4/2 Eb5/1 D5/.5 C5/.5 G5/1 Eb5/1 D5/.5 C5/.5 Bb4/.5 A4/.5 C5/2 '
    + 'F4/1 Bb4/.5 C5/.5 D5/1 Bb4/1 G5/1.5 F5/.5 Eb5/2 D5/.5 Eb5/.5 F5/.5 G5/.5 F5/1 D5/1 C5/1 A4/.5 C5/.5 Bb4/1 R/1';
  const bars = ['Bb', 'Bb', 'Bb', 'Bb', 'Eb', 'Eb', 'F', 'F', 'Bb', 'Bb', 'Eb', 'Eb', 'Bb', 'Bb', 'F', 'Bb'];
  for (let rep = 0; rep < 2; rep++) {
    const o = intro + rep * 32;
    for (const [b, d, m] of seq(mel).notes) { ev.push([o + b, 'tpt', m, d * 0.92, 0.85]); ev.push([o + b, 'tpt2', m - (rep ? 3 : 0) - 0, d * 0.92, 0.0]); }
    bars.forEach((c, i) => {
      const ch = CH[c], b = o + i * 2;
      ev.push([b, 'tuba', ch[0] - 12, 0.8, 0.9], [b + 1, 'tuba', ch[0] - 5, 0.8, 0.8]);
      ev.push([b + 0.5, 'tbn', ch[1], 0.35, 0.6], [b + 0.5, 'tbn', ch[2], 0.35, 0.6], [b + 1.5, 'tbn', ch[1], 0.35, 0.6], [b + 1.5, 'tbn', ch[2], 0.35, 0.6]);
      ev.push([b, 'bd', 0, 1, 0.9], [b + 1, 'sn', 0, 0.5, 0.65], [b + 0.5, 'hh', 0, 0.25, 0.35], [b + 1.5, 'hh', 0, 0.25, 0.35]);
      if (i === 7 || i === 15) for (let k = 0; k < 4; k++) ev.push([b + 1 + k * 0.25, 'sn', 0, 0.25, 0.5 + k * 0.1]);
      if (i === 0 || i === 8) ev.push([b, 'cym', 0, 2, 0.9]);
    });
  }
  const end = intro + 64;
  ev.push([end, 'cym', 0, 3, 1], [end, 'bd', 0, 1, 1]);
  for (const m of [58, 62, 65]) ev.push([end, 'tpt', m + 12, 1.5, 1]);
  for (const m of CH.Bb) ev.push([end, 'tbn', m, 1.5, 0.9]);
  ev.push([end, 'tuba', 34, 1.5, 1]);
  return { bpm, ev, len: end + 3 };
}
function groove() {
  const ev = [], bpm = 104;
  const riff = [0, null, 0, 3, 5, null, 6, 7];
  const plan = [0, 0, 0, 0, 5, 5, 0, 7, 0, 0, 0, 0, 5, 5, 0, 7];
  plan.forEach((tr, bar) => {
    const b = bar * 4;
    riff.forEach((n, k) => { if (n !== null) ev.push([b + k * 0.5, 'tuba', 34 + tr + n, 0.42, 0.95]); });
    ev.push([b, 'bd', 0, 1, 1], [b + 1.5, 'bd', 0, 1, 0.7], [b + 2, 'bd', 0, 1, 0.9], [b + 1, 'sn', 0, 1, 0.9], [b + 3, 'sn', 0, 1, 0.95]);
    for (let k = 0; k < 8; k++) ev.push([b + k * 0.5, 'hh', 0, 0.5, k % 2 ? 0.25 : 0.4]);
    // horn stabs on the "and" of 2 and on 4
    const ch = [46 + tr + 12, 50 + tr + 12, 56 + tr + 12];
    for (const at of [1.5, 3]) for (const m of ch) ev.push([b + at, 'tbn', m, 0.3, 0.8]);
    if (bar % 4 === 2 || bar % 4 === 3) { // trumpet shout line
      const line = bar % 4 === 2 ? 'F5/.5 F5/.5 Ab5/.5 F5/1 Db5/.5 Bb4/1' : 'Bb4/.5 Db5/.5 F5/.5 Ab5/.5 Bb5/1.5 R/.5';
      for (const [nb, d, m] of seq(line).notes) ev.push([b + nb, 'tpt', m + tr, d * 0.9, 0.9]);
    }
    if (bar % 4 === 0) ev.push([b, 'cym', 0, 2, 0.7]);
  });
  return { bpm, ev, len: 64, clap: true };
}
function fanfare() {
  const ev = [], bpm = 120;
  const a = seq('F4/.33 F4/.33 F4/.34 Bb4/1 D5/.5 F5/.5 Bb5/2 R/1 F4/.33 F4/.33 F4/.34 C5/1 Eb5/.5 G5/.5 C6/2 R/1 D5/.5 F5/.5 Bb5/.5 D6/.5 F6/3');
  for (const [b, d, m] of a.notes) { ev.push([b, 'tpt', m, d * 0.9, 0.95]); if (m > 66) ev.push([b, 'tbn', m - 16, d * 0.9, 0.7]); }
  ev.push([1, 'cym', 0, 2, 0.8], [1, 'bd', 0, 1, 1], [5, 'bd', 0, 1, 1], [5, 'cym', 0, 2, 0.8], [9, 'bd', 0, 1, 1], [11, 'cym', 0, 3, 1], [11, 'bd', 0, 1, 1]);
  for (let k = 0; k < 8; k++) ev.push([9 + k * 0.25, 'sn', 0, 0.25, 0.4 + k * 0.07]);
  ev.push([3.5, 'hey', 0, 1, 1], [7.5, 'hey', 0, 1, 1], [14, 'hey', 0, 1, 1]);
  ev.push([11, 'tuba', 34, 3, 1]);
  return { bpm, ev, len: 15 };
}
function cadence() {
  const ev = [], bpm = 116;
  const sn = 'x.x.xxx.x.xx.x.x x.x.xxx.x.xx.xxx x.xxx.x.xx.x.x.x xxxxxxxx.x.x.x.x';
  sn.replace(/\s/g, '').split('').forEach((c, i) => { if (c === 'x') ev.push([i * 0.25, 'sn', 0, 0.25, (i % 4 === 0 ? 0.8 : 0.45) + Math.random() * 0.1]); });
  for (let b = 0; b < 16; b++) { if (b % 2 === 0) ev.push([b, 'bd', 0, 1, 0.8]); if (b % 4 === 3) ev.push([b + 0.5, 'tom', 0, 0.5, 0.6]); }
  ev.push([0, 'cym', 0, 1, 0.5], [8, 'cym', 0, 1, 0.5]);
  return { bpm, ev, len: 16 };
}
function stinger() {
  const ev = [], bpm = 140;
  for (const at of [0, 0.75]) { for (const m of [58, 62, 65, 70]) ev.push([at, 'tpt', m + 12 * (m < 66 ? 1 : 0), 0.4, 1]); for (const m of CH.Bb) ev.push([at, 'tbn', m, 0.4, 0.9]); ev.push([at, 'bd', 0, 1, 1]); }
  ev.push([0.75, 'cym', 0, 2, 1], [0.75, 'tuba', 34, 0.8, 1]);
  return { bpm, ev, len: 3 };
}
const SONGS = { march, groove, fanfare, cadence, stinger };

// ------------------------------------------------------------------------------------------------ engine
/** everything generated sample by sample; runs on a worker (js/core/synth.js) */
export const synth = (ac) => ({ ir: arenaIR(ac), white: noiseBuf(ac, 2), pink: noiseBuf(ac, 4, 'pink'), brown: noiseBuf(ac, 4, 'brown'), claps: clapLoop(ac), stomp: stompBuf(ac), clap: clapBurst(ac) });

export function createArenaAudio(ctx) {
  let A = null, failed = false, made = null, making = false;
  const lis = { x: 0, y: 2, z: 0, rx: 1, rz: 0 };
  const band = { song: null, t0: 0, i: 0, spb: 0.5, pos: [-24, 7, 24], level: 1, onEnd: null };
  const chant = { name: null, t0: 0, spb: 0.5, cyc: 0, n: 0, next: 0, level: 1, onBeat: null };
  const state = { mode: 'off', level: 0, muffle: 18000, idleT: 0, running: false };

  function ensure() {
    if (A || failed) return A;
    const au = ctx.audio; if (!au || !au.ac || !au.sfx || au.ac.state !== 'running') return null;
    if (!made) {
      if (!making) { making = true; import('../core/synth.js').then((m) => m.synthOffThread(au.ac, import.meta.url)).then((r) => { made = r; }).catch((e) => { failed = true; console.warn('[mackey] sound synthesis failed', e); }); }
      return null;
    }
    try { build(au); } catch (e) { failed = true; console.warn('[mackey] audio unavailable', e); }
    return A;
  }
  function build(au) {
    const ac = au.ac;
    const out = ac.createGain(); out.gain.value = 0; out.connect(au.sfx);
    const thump = ac.createBiquadFilter(); thump.type = 'lowshelf'; thump.frequency.value = 160; thump.gain.value = 0;
    const muffle = ac.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 18000; muffle.Q.value = 0.5;
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -12; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = 0.008; comp.release.value = 0.3;
    comp.connect(muffle); muffle.connect(thump); thump.connect(out);
    const pre = ac.createGain(); pre.connect(comp);
    const dry = ac.createGain(); dry.connect(pre);
    const verbIn = ac.createGain(), pd = ac.createDelay(0.2); pd.delayTime.value = 0.022;
    const conv = ac.createConvolver(); conv.buffer = made.ir;
    const verbOut = ac.createGain(); verbOut.gain.value = 0.55;
    verbIn.connect(pd); pd.connect(conv); conv.connect(verbOut); verbOut.connect(pre);
    const crowd = ac.createGain(); crowd.gain.value = 1; crowd.connect(dry);
    const crowdSend = ac.createGain(); crowdSend.gain.value = 0.3; crowd.connect(crowdSend); crowdSend.connect(verbIn);
    // PA chain: horn-speaker band-pass + slap-back from the far side of the bowl
    const paIn = ac.createGain(); paIn.gain.value = 1;
    const paHp = ac.createBiquadFilter(); paHp.type = 'highpass'; paHp.frequency.value = 260;
    const paPk = ac.createBiquadFilter(); paPk.type = 'peaking'; paPk.frequency.value = 2300; paPk.gain.value = 5; paPk.Q.value = 0.8;
    const paLp = ac.createBiquadFilter(); paLp.type = 'lowpass'; paLp.frequency.value = 4300;
    const paOut = ac.createGain(); paOut.gain.value = 0.9;
    const slap = ac.createDelay(1); slap.delayTime.value = 0.19; const slapG = ac.createGain(); slapG.gain.value = 0.32; const slapLp = ac.createBiquadFilter(); slapLp.type = 'lowpass'; slapLp.frequency.value = 2200;
    paIn.connect(paHp); paHp.connect(paPk); paPk.connect(paLp); paLp.connect(paOut);
    paOut.connect(slap); slap.connect(slapLp); slapLp.connect(slapG); slapG.connect(slap); slapG.connect(dry);
    paOut.connect(dry); const paSend = ac.createGain(); paSend.gain.value = 0.7; paOut.connect(paSend); paSend.connect(verbIn);
    // band bus (positioned at the band's seats)
    const bandIn = ac.createGain(); bandIn.gain.value = 0.9;
    const bandLp = ac.createBiquadFilter(); bandLp.type = 'lowpass'; bandLp.frequency.value = 7000;
    const bandPan = ac.createStereoPanner(); const bandG = ac.createGain(); bandG.gain.value = 0.5; const bandSend = ac.createGain(); bandSend.gain.value = 0.5;
    bandIn.connect(bandLp); bandLp.connect(bandPan); bandPan.connect(bandG); bandG.connect(dry); bandPan.connect(bandSend); bandSend.connect(verbIn);
    const { white, pink, brown } = made;
    A = { ac, au, out, muffle, thump, comp, pre, dry, verbIn, crowd, crowdSend, paIn, bandIn, bandPan, bandG, bandSend, white, pink, brown, bufs: {}, layers: {} };
    // crowd layers: start on noise, swapped for rendered voices as they finish
    const layer = (name, buf, type, freq, q = 0.7) => {
      const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ac.createGain(); g.gain.value = 0; f.connect(g); g.connect(crowd);
      const L = { f, g, src: null, sg: null, level: 0 };
      A.layers[name] = L; setBuf(L, buf); return L;
    };
    layer('murmur', pink, 'bandpass', 700, 0.5);
    layer('cheer', pink, 'lowpass', 2500, 0.6);
    layer('applause', made.claps, 'highpass', 500, 0.5);
    layer('rumble', brown, 'lowpass', 140, 0.8);
    layer('boo', brown, 'lowpass', 900, 0.6);
    layer('room', pink, 'lowpass', 260, 0.5);
    A.bufs.stomp = made.stomp; A.bufs.clap = made.clap;
    renderAll().catch((e) => console.warn('[mackey] crowd render failed', e));
    // hidden tab: silence our loops (they would otherwise drone on at their last level)
    document.addEventListener('visibilitychange', () => { if (A) A.out.gain.setTargetAtTime(document.hidden ? 0 : A.out.gain.value, ac.currentTime, 0.1); });
  }
  function setBuf(L, buf) {
    const ac = A.ac, t = ac.currentTime;
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const sg = ac.createGain(); sg.gain.setValueAtTime(0, t); sg.gain.linearRampToValueAtTime(1, t + 1.2);
    src.connect(sg); sg.connect(L.f); src.start(t, Math.random() * buf.duration);
    if (L.src) { const o = L.src, og = L.sg; og.gain.setValueAtTime(og.gain.value, t); og.gain.linearRampToValueAtTime(0, t + 1.2); o.stop(t + 1.3); }
    L.src = src; L.sg = sg; L.buf = buf;
  }
  async function renderAll() {
    const wait = () => new Promise((r) => setTimeout(r, 30));
    const babble = await renderBabble(); if (!A) return; A.bufs.babble = babble; setBuf(A.layers.murmur, babble); A.layers.murmur.f.type = 'lowpass'; A.layers.murmur.f.frequency.value = 3600;
    await wait();
    const cheer = await renderCheer(); A.bufs.cheer = cheer; setBuf(A.layers.cheer, cheer); A.layers.cheer.f.frequency.value = 4000;
    await wait();
    const boo = await renderBoo(); A.bufs.boo = boo; setBuf(A.layers.boo, boo); A.layers.boo.f.frequency.value = 2400;
    await wait();
    A.bufs.groan = await renderGroan();
    for (const k of Object.keys(SYL)) { await wait(); A.bufs['syl_' + k] = await renderSyl(k); }
    for (const k of Object.keys(PHRASES)) { await wait(); A.bufs['pa_' + k] = await renderPA(k); }
    A.ready = true;
  }

  // ---------------------------------------------------------------------------------------------- spatial helpers
  function spot(x, y, z, { gain = 1, send = null, ref = 5 } = {}) {
    const ac = A.ac, dx = x - lis.x, dy = y - lis.y, dz = z - lis.z, d = Math.hypot(dx, dy, dz);
    const g = ac.createGain(), p = ac.createStereoPanner();
    const k = clamp(1 / (1 + Math.max(0, d - 1.5) / ref), 0, 1);
    g.gain.value = gain * k;
    p.pan.value = d > 0.5 ? clamp((dx * lis.rx + dz * lis.rz) / d, -1, 1) * 0.85 : 0;
    g.connect(p); p.connect(A.dry);
    const s = A.ac.createGain(); s.gain.value = gain * (send ?? clamp(0.25 + d / 40, 0.25, 1.1)) * Math.max(0.35, k); g.connect(s); s.connect(A.verbIn);
    return g;
  }
  const near = (x, z, r) => Math.hypot(x - lis.x, z - lis.z) < r;

  // ---------------------------------------------------------------------------------------------- court sounds
  const S = {
    bounce(x, z, v = 0.7) {
      if (state.mode !== 'inside' || !near(x, z, 45)) return;
      const ac = A.ac, t = ac.currentTime + 0.005, o = spot(x, 0.1, z, { gain: v * 0.9, ref: 4 });
      const os = ac.createOscillator(), og = ac.createGain(); os.frequency.setValueAtTime(155, t); os.frequency.exponentialRampToValueAtTime(78, t + 0.07);
      og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(0.55, t + 0.002); og.gain.exponentialRampToValueAtTime(0.001, t + 0.13); os.connect(og); og.connect(o); os.start(t); os.stop(t + 0.15);
      const n = ac.createBufferSource(); n.buffer = A.white; const nf = ac.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1700; nf.Q.value = 1.1; const ng = ac.createGain();
      ng.gain.setValueAtTime(0.35, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.02); n.connect(nf); nf.connect(ng); ng.connect(o); n.start(t, Math.random()); n.stop(t + 0.03);
      const rr = ac.createBufferSource(); rr.buffer = A.white; const rf = ac.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 520 + Math.random() * 80; rf.Q.value = 14; const rg = ac.createGain();
      rg.gain.setValueAtTime(0.5, t); rg.gain.exponentialRampToValueAtTime(0.001, t + 0.12); rr.connect(rf); rf.connect(rg); rg.connect(o); rr.start(t, Math.random()); rr.stop(t + 0.14);
    },
    squeak(x, z, v = 0.6) {
      if (state.mode !== 'inside' || !near(x, z, 40)) return;
      const ac = A.ac, o = spot(x, 0.05, z, { gain: 0.16 * v, ref: 5 });
      const n = Math.random() < 0.4 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const t = ac.currentTime + 0.005 + k * (0.07 + Math.random() * 0.05), f = 2300 + Math.random() * 1700, L = 0.06 + Math.random() * 0.1;
        const os = ac.createOscillator(); os.type = 'triangle'; os.frequency.setValueAtTime(f, t); os.frequency.linearRampToValueAtTime(f * (1.05 + Math.random() * 0.15), t + L);
        const fm = ac.createOscillator(), fg = ac.createGain(); fm.type = 'square'; fm.frequency.value = 55 + Math.random() * 60; fg.gain.value = f * 0.08; fm.connect(fg); fg.connect(os.frequency);
        const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 2.5;
        const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.008); g.gain.setValueAtTime(1, t + L * 0.7); g.gain.linearRampToValueAtTime(0, t + L);
        os.connect(bp); bp.connect(g); g.connect(o); os.start(t); fm.start(t); os.stop(t + L + 0.02); fm.stop(t + L + 0.02);
      }
    },
    rim(x, z, { hard = false, soft = false } = {}) {
      if (state.mode !== 'inside') { if (hard) S.thud(0.2); return; }
      const ac = A.ac, o = spot(x, 3.05, z, { gain: soft ? 0.5 : 0.9, ref: 7 });
      const hits = soft ? 2 + Math.floor(Math.random() * 2) : 1;
      for (let h = 0; h < hits; h++) {
        const t = ac.currentTime + 0.005 + h * (0.07 + Math.random() * 0.05), amp = (h ? 0.45 : 1) / (1 + h * 0.6);
        [[480, 0.5], [1130, 0.34], [1925, 0.26], [2790, 0.2], [3640, 0.13], [5150, 0.08]].forEach(([f, d], i) => {
          const os = ac.createOscillator(); os.frequency.value = f * (0.96 + Math.random() * 0.08);
          const g = ac.createGain(); const dd = d * (hard ? 1.2 : 0.8);
          g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp * [0.3, 0.22, 0.16, 0.12, 0.08, 0.05][i], t + 0.002); g.gain.exponentialRampToValueAtTime(0.0005, t + dd);
          os.connect(g); g.connect(o); os.start(t); os.stop(t + dd + 0.02);
        });
        const n = ac.createBufferSource(); n.buffer = A.white; const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2200; const ng = ac.createGain();
        ng.gain.setValueAtTime(0.4 * amp, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.03); n.connect(hp); hp.connect(ng); ng.connect(o); n.start(t, Math.random()); n.stop(t + 0.05);
        const lo = ac.createOscillator(), lg = ac.createGain(); lo.frequency.setValueAtTime(110, t); lo.frequency.exponentialRampToValueAtTime(70, t + 0.15); lg.gain.setValueAtTime(0.35 * amp, t); lg.gain.exponentialRampToValueAtTime(0.001, t + 0.18); lo.connect(lg); lg.connect(o); lo.start(t); lo.stop(t + 0.2);
      }
    },
    backboard(x, z) {
      if (state.mode !== 'inside') return;
      const ac = A.ac, t = ac.currentTime + 0.005, o = spot(x, 3.3, z, { gain: 0.8, ref: 7 });
      const lo = ac.createOscillator(), lg = ac.createGain(); lo.frequency.setValueAtTime(120, t); lo.frequency.exponentialRampToValueAtTime(65, t + 0.2); lg.gain.setValueAtTime(0.6, t); lg.gain.exponentialRampToValueAtTime(0.001, t + 0.25); lo.connect(lg); lg.connect(o); lo.start(t); lo.stop(t + 0.28);
      const n = ac.createBufferSource(); n.buffer = A.white; const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 3; const ng = ac.createGain();
      const am = ac.createOscillator(), amg = ac.createGain(); am.frequency.value = 38; amg.gain.value = 0.15; am.connect(amg); amg.connect(ng.gain);
      ng.gain.setValueAtTime(0.25, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.35); n.connect(bp); bp.connect(ng); ng.connect(o); n.start(t, Math.random()); am.start(t); n.stop(t + 0.4); am.stop(t + 0.4);
    },
    swish(x, z) {
      if (state.mode !== 'inside' || !near(x, z, 40)) return;
      const ac = A.ac, t = ac.currentTime + 0.005, o = spot(x, 2.8, z, { gain: 0.45, ref: 6 });
      const n = ac.createBufferSource(); n.buffer = A.white; const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.9;
      bp.frequency.setValueAtTime(6500, t); bp.frequency.exponentialRampToValueAtTime(2200, t + 0.28);
      const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.04); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      n.connect(bp); bp.connect(g); g.connect(o); n.start(t, Math.random()); n.stop(t + 0.4);
    },
    whistle(x, z, kind = 'foul') {
      const ac = A.ac, t0 = ac.currentTime + 0.01;
      const o = state.mode === 'inside' ? spot(x, 1.7, z, { gain: 0.32, ref: 9, send: 0.7 }) : A.dry;
      const pat = kind === 'foul' ? [[0, 0.09], [0.13, 0.55]] : kind === 'timeout' ? [[0, 0.12], [0.18, 0.12], [0.36, 0.3]] : kind === 'violation' || kind === 'out' ? [[0, 0.1], [0.16, 0.3]] : [[0, 0.25]];
      const os = ac.createOscillator(); os.frequency.value = 2950 + Math.random() * 300;
      const os2 = ac.createOscillator(); os2.frequency.value = os.frequency.value * 2.01; const g2 = ac.createGain(); g2.gain.value = 0.18; os2.connect(g2);
      const fm = ac.createOscillator(), fg = ac.createGain(); fm.frequency.value = 28 + Math.random() * 12; fg.gain.value = 260; fm.connect(fg); fg.connect(os.frequency); fg.connect(os2.frequency);
      const g = ac.createGain(); g.gain.value = 0; os.connect(g); g2.connect(g); g.connect(o);
      for (const [a, d] of pat) { g.gain.setValueAtTime(0, t0 + a); g.gain.linearRampToValueAtTime(0.5, t0 + a + 0.015); g.gain.setValueAtTime(0.5, t0 + a + d); g.gain.linearRampToValueAtTime(0, t0 + a + d + 0.03); }
      const end = t0 + pat[pat.length - 1][0] + pat[pat.length - 1][1] + 0.1;
      os.start(t0); os2.start(t0); fm.start(t0); os.stop(end); os2.stop(end); fm.stop(end);
    },
    horn(kind = 'end') {
      const ac = A.ac, t = ac.currentTime + 0.01, dur = kind === 'end' ? 2.3 : kind === 'shot' ? 1.0 : 0.85;
      const o = spot(0, 12, 0, { gain: 0.55, ref: 30, send: 0.8 });
      const sh = ac.createWaveShaper(); const curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 3); } sh.curve = curve;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 0.6;
      const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.02); g.gain.setValueAtTime(0.5, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
      for (const [f, type] of [[247, 'sawtooth'], [249.5, 'sawtooth'], [370, 'square']]) { const os = ac.createOscillator(); os.type = type; os.frequency.value = f; const og = ac.createGain(); og.gain.value = 0.3; os.connect(og); og.connect(sh); os.start(t); os.stop(t + dur + 0.1); }
      sh.connect(bp); bp.connect(g); g.connect(o);
    },
    chime() {
      const ac = A.ac, t = ac.currentTime + 0.01, o = spot(0, 13, 0, { gain: 0.25, ref: 30, send: 0.9 });
      [[659.3, 0], [523.3, 0.32], [784, 0.64]].forEach(([f, a]) => { const os = ac.createOscillator(); os.frequency.value = f; const g = ac.createGain(); g.gain.setValueAtTime(0, t + a); g.gain.linearRampToValueAtTime(0.4, t + a + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + a + 1.2); os.connect(g); g.connect(o); os.start(t + a); os.stop(t + a + 1.3); });
    },
    pa(name, gain = 1) {
      const b = A.bufs['pa_' + name]; if (!b) return;
      const ac = A.ac, t = ac.currentTime + 0.02, s = ac.createBufferSource(); s.buffer = b; s.playbackRate.value = 0.97 + Math.random() * 0.06;
      const g = ac.createGain(); g.gain.value = 0.55 * gain; s.connect(g); g.connect(A.paIn); s.start(t);
    },
    // crowd one-shots
    roar(k = 1, hold = 1.5) {
      const b = A.bufs.cheer; if (!b) return;
      const ac = A.ac, t = ac.currentTime + 0.02, s = ac.createBufferSource(); s.buffer = b; s.loop = true;
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(2500, t); f.frequency.linearRampToValueAtTime(5500, t + 0.4); f.frequency.setTargetAtTime(3200, t + hold, 1.2);
      const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.85 * k, t + 0.25); g.gain.setTargetAtTime(0.6 * k, t + 0.6, 0.6); g.gain.setTargetAtTime(0, t + hold, 1.1);
      s.connect(f); f.connect(g); g.connect(A.crowd); s.start(t, Math.random() * b.duration); s.stop(t + hold + 6);
      const c2 = ac.createBufferSource(); c2.buffer = b; c2.loop = true; c2.playbackRate.value = 1.06; const g2 = ac.createGain(); g2.gain.setValueAtTime(0, t); g2.gain.linearRampToValueAtTime(0.55 * k, t + 0.35); g2.gain.setTargetAtTime(0, t + hold * 0.8, 1.0);
      c2.connect(g2); g2.connect(A.crowd); c2.start(t, Math.random() * b.duration); c2.stop(t + hold + 6);
      // floor-shaking low end
      const r = ac.createBufferSource(); r.buffer = A.brown; r.loop = true; const rf = ac.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 120; const rg = ac.createGain();
      rg.gain.setValueAtTime(0, t); rg.gain.linearRampToValueAtTime(0.5 * k, t + 0.3); rg.gain.setTargetAtTime(0, t + hold, 0.8); r.connect(rf); rf.connect(rg); rg.connect(A.crowd); r.start(t); r.stop(t + hold + 5);
    },
    groan(k = 1) {
      const b = A.bufs.groan; if (!b) return;
      const ac = A.ac, s = ac.createBufferSource(); s.buffer = b; s.playbackRate.value = 0.95 + Math.random() * 0.1; const g = ac.createGain(); g.gain.value = 0.6 * k; s.connect(g); g.connect(A.crowd); s.start(ac.currentTime + 0.05);
    },
    thud(k = 0.3) { // a muffled roar/bang heard through the walls
      const ac = A.ac, t = ac.currentTime + 0.01, r = ac.createBufferSource(); r.buffer = A.brown; const g = ac.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(k, t + 0.2); g.gain.setTargetAtTime(0, t + 1.2, 0.6); r.connect(g); g.connect(A.crowd); r.start(t, Math.random()); r.stop(t + 4);
    },
  };

  // ---------------------------------------------------------------------------------------------- chants
  const PATTERNS = {
    defense: { spb: 0.5, beats: 4, ev: [[0, 'de'], [1, 'fense'], [2, 'stomp'], [3, 'stomp']] },
    letsgo: { spb: 0.4, beats: 8, ev: [[0, 'lets'], [1, 'go'], [2, 'boi'], [2.5, 'lers'], [4, 'clap'], [5, 'clap'], [6, 'clap'], [6.5, 'clap'], [7, 'clap']] },
    boilerup: { spb: 0.45, beats: 4, ev: [[0, 'boi'], [0.5, 'lers'], [2, 'up'], [2.05, 'stomp']] },
    airball: { spb: 0.55, beats: 3, ev: [[0, 'air'], [1, 'ball']] },
    stomp: { spb: 0.45, beats: 4, ev: [[0, 'stomp'], [1, 'stomp'], [2, 'clap'], [3.5, 'stomp']] },
  };
  function startChant(name, cycles = 4, level = 1) {
    if (!A) return;
    const P = PATTERNS[name]; if (!P) return;
    chant.name = name; chant.P = P; chant.spb = P.spb; chant.t0 = A.ac.currentTime + 0.15; chant.cyc = cycles; chant.next = 0; chant.level = level;
  }
  function stopChant() { chant.name = null; }
  function chantTick() {
    if (!chant.name) return;
    const ac = A.ac, P = chant.P, horizon = ac.currentTime + 0.25;
    for (;;) {
      const cyc = Math.floor(chant.next / P.ev.length), e = P.ev[chant.next % P.ev.length];
      if (cyc >= chant.cyc) { if (ac.currentTime > chant.t0 + cyc * P.beats * P.spb) chant.name = null; return; }
      const t = chant.t0 + (cyc * P.beats + e[0]) * P.spb;
      if (t > horizon) return;
      chant.next++;
      if (t < ac.currentTime - 0.05) continue;
      const kind = e[1], lv = chant.level * (state.mode === 'inside' ? 1 : 0.6);
      const b = kind === 'stomp' ? A.bufs.stomp : kind === 'clap' ? A.bufs.clap : A.bufs['syl_' + kind];
      if (!b) continue;
      const s = ac.createBufferSource(); s.buffer = b; s.playbackRate.value = 0.98 + Math.random() * 0.04;
      const g = ac.createGain(); g.gain.value = (kind === 'stomp' ? 1.1 : kind === 'clap' ? 0.8 : 0.75) * lv;
      s.connect(g); g.connect(A.crowd); s.start(t);
    }
  }

  // ---------------------------------------------------------------------------------------------- pep band
  function play(name, { onEnd = null, level = 1 } = {}) {
    if (!A) return false;
    const song = SONGS[name](); band.song = song; band.name = name; band.spb = 60 / song.bpm; band.t0 = A.ac.currentTime + 0.12; band.i = 0; band.onEnd = onEnd; band.level = level;
    song.ev.sort((a, b) => a[0] - b[0]);
    return true;
  }
  function stopBand(fade = 0.5) { if (!A || !band.song) return; band.song = null; const t = A.ac.currentTime; A.bandIn.gain.setTargetAtTime(0, t, fade / 3); setTimeout(() => { if (A && !band.song) A.bandIn.gain.value = 0.9; }, fade * 1000 + 200); }
  function bandTick() {
    const song = band.song; if (!song) return;
    const ac = A.ac, now = ac.currentTime, horizon = now + 0.3;
    while (band.i < song.ev.length) {
      const e = song.ev[band.i], t = band.t0 + e[0] * band.spb;
      if (t > horizon) break;
      band.i++;
      if (t < now - 0.03) continue;
      note(e, t);
    }
    if (now > band.t0 + song.len * band.spb) { const cb = band.onEnd; band.song = null; cb && cb(); }
  }
  function note([, kind, m, d, v], t) {
    const ac = A.ac, dur = d * band.spb, out = A.bandIn, lv = band.level;
    if (kind === 'tpt' || kind === 'tbn' || kind === 'tpt2') {
      if (v <= 0) return;
      for (let s = 0; s < 2; s++) { // two players per part, slightly apart
        const tt = t + s * 0.012 + Math.random() * 0.008, f = mtof(m) * (s ? 1.0035 : 0.9975);
        const o1 = ac.createOscillator(), o2 = ac.createOscillator(); o1.type = 'sawtooth'; o2.type = kind === 'tbn' ? 'sawtooth' : 'square'; o1.frequency.value = f; o2.frequency.value = f * 1.002;
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2;
        const br = kind === 'tbn' ? 2.2 : 3.2;
        lp.frequency.setValueAtTime(f * 1.2, tt); lp.frequency.linearRampToValueAtTime(f * (br + 4 * v), tt + 0.04); lp.frequency.setTargetAtTime(f * (br + 1.6 * v), tt + 0.06, 0.08);
        const g = ac.createGain(), a = (kind === 'tbn' ? 0.06 : 0.07) * v * lv;
        g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(a, tt + 0.025); g.gain.setTargetAtTime(a * 0.75, tt + 0.05, 0.08); g.gain.setValueAtTime(a * 0.75, tt + Math.max(0.05, dur - 0.04)); g.gain.linearRampToValueAtTime(0, tt + dur + 0.06);
        const og2 = ac.createGain(); og2.gain.value = kind === 'tbn' ? 0.5 : 0.25;
        o1.connect(lp); o2.connect(og2); og2.connect(lp); lp.connect(g); g.connect(out);
        if (dur > 0.45) { const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 5.3 + Math.random(); lg.gain.setValueAtTime(0, tt); lg.gain.linearRampToValueAtTime(f * 0.006, tt + 0.35); lfo.connect(lg); lg.connect(o1.frequency); lfo.start(tt); lfo.stop(tt + dur + 0.1); }
        o1.start(tt); o2.start(tt); o1.stop(tt + dur + 0.1); o2.stop(tt + dur + 0.1);
      }
    } else if (kind === 'tuba') {
      const f = mtof(m), o = ac.createOscillator(), o2 = ac.createOscillator(); o.type = 'sawtooth'; o2.type = 'sine'; o.frequency.value = f; o2.frequency.value = f;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(f * 2, t); lp.frequency.linearRampToValueAtTime(f * 5, t + 0.04); lp.frequency.setTargetAtTime(f * 3, t + 0.05, 0.1);
      const g = ac.createGain(), a = 0.16 * v * lv; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.03); g.gain.setTargetAtTime(a * 0.7, t + 0.06, 0.1); g.gain.setValueAtTime(a * 0.7, t + Math.max(0.05, dur - 0.04)); g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
      const sg = ac.createGain(); sg.gain.value = 0.8; o.connect(lp); o2.connect(sg); sg.connect(lp); lp.connect(g); g.connect(out); o.start(t); o2.start(t); o.stop(t + dur + 0.1); o2.stop(t + dur + 0.1);
    } else if (kind === 'bd' || kind === 'tom') {
      const o = ac.createOscillator(), g = ac.createGain(), f0 = kind === 'bd' ? 85 : 150;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.55, t + 0.15);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5 * v * lv, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'bd' ? 0.4 : 0.3));
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.45);
    } else if (kind === 'sn') {
      const n = ac.createBufferSource(); n.buffer = A.white; const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 0.6;
      const g = ac.createGain(); g.gain.setValueAtTime(0.32 * v * lv, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      n.connect(bp); bp.connect(g); g.connect(out); n.start(t, Math.random()); n.stop(t + 0.18);
      const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(160, t + 0.06); const og = ac.createGain(); og.gain.setValueAtTime(0.2 * v * lv, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.08); o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.1);
    } else if (kind === 'cym' || kind === 'hh') {
      const n = ac.createBufferSource(); n.buffer = A.white; const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = kind === 'hh' ? 7500 : 4500;
      const pk = ac.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 8000; pk.gain.value = 6;
      const dd = kind === 'hh' ? 0.06 : 1.4 * Math.max(0.6, d / 2);
      const g = ac.createGain(); g.gain.setValueAtTime((kind === 'hh' ? 0.1 : 0.22) * v * lv, t); g.gain.exponentialRampToValueAtTime(0.001, t + dd);
      n.connect(hp); hp.connect(pk); pk.connect(g); g.connect(out); n.start(t, Math.random()); n.stop(t + dd + 0.05);
    } else if (kind === 'hey') {
      const b = A.bufs.syl_hey; if (!b) return;
      const s = ac.createBufferSource(); s.buffer = b; const g = ac.createGain(); g.gain.value = 0.9; s.connect(g); g.connect(A.crowd); s.start(t);
    }
  }

  // ---------------------------------------------------------------------------------------------- per-frame
  /**
   * mode: 'inside' | 'outside' | 'off'; level 0..1 (outside proximity); listener: { x, y, z, rx, rz } local;
   * mix: { murmur, cheer, cheerBright, applause, rumble, boo } target levels; muffle: low-pass Hz.
   */
  function update(dt, mode, level, listener, mix, muffle = 18000) {
    if (mode === 'off' && !A) return;
    if (!ensure()) return;
    const ac = A.ac, t = ac.currentTime;
    Object.assign(lis, listener || {});
    state.mode = mode;
    const target = mode === 'off' || document.hidden ? 0 : level;
    A.out.gain.setTargetAtTime(target, t, mode === 'off' ? 0.6 : 0.25);
    A.muffle.frequency.setTargetAtTime(muffle, t, 0.2);
    A.thump.gain.setTargetAtTime(mode === 'outside' ? 6 : 0, t, 0.3);
    // stop the loops while silent for a while, restart when audible again
    if (target <= 0.001) { state.idleT += dt; if (state.idleT > 4 && state.running) { for (const L of Object.values(A.layers)) { try { L.src.stop(); } catch { /* */ } L.src = null; } state.running = false; } return; }
    state.idleT = 0;
    if (!state.running) { for (const L of Object.values(A.layers)) if (!L.src && L.buf) setBuf(L, L.buf); state.running = true; }
    if (mix) {
      const L = A.layers;
      L.murmur.g.gain.setTargetAtTime(mix.murmur ?? 0.3, t, 0.4);
      L.cheer.g.gain.setTargetAtTime(mix.cheer ?? 0.05, t, mix.cheerFast ? 0.08 : 0.35);
      L.cheer.f.frequency.setTargetAtTime(1800 + 3800 * clamp(mix.cheerBright ?? 0.3, 0, 1), t, 0.3);
      L.applause.g.gain.setTargetAtTime(mix.applause ?? 0.02, t, 0.25);
      L.rumble.g.gain.setTargetAtTime(mix.rumble ?? 0.05, t, 0.06);
      L.boo.g.gain.setTargetAtTime(mix.boo ?? 0, t, 0.35);
      L.room.g.gain.setTargetAtTime(mode === 'inside' ? 0.05 : 0, t, 0.5);
    }
    // band position / pan
    const [bx, by, bz] = band.pos, dx = bx - lis.x, dz = bz - lis.z, d = Math.hypot(dx, by - lis.y, dz);
    A.bandPan.pan.setTargetAtTime(d > 1 ? clamp((dx * lis.rx + dz * lis.rz) / d, -1, 1) * 0.8 : 0, t, 0.2);
    A.bandG.gain.setTargetAtTime(clamp(1.2 / (1 + d / 14), 0.12, 1), t, 0.2);
    bandTick(); chantTick();
  }
  return {
    update, play, stopBand, startChant, stopChant,
    get ready() { return !!(A && A.ready); },
    get graph() { return A; },
    get bandPlaying() { return !!band.song; }, get bandName() { return band.song ? band.name : null; },
    bandBeat() { return A && band.song ? (A.ac.currentTime - band.t0) / band.spb : -1; },
    chantBeat() { return A && chant.name ? (A.ac.currentTime - chant.t0) / chant.spb : -1; },
    get chanting() { return chant.name; },
    sfx: new Proxy(S, { get: (o, k) => (...args) => { if (!A) return; try { o[k](...args); } catch (e) { console.warn('[mackey] sfx', String(k), e); } } }),
  };
}
