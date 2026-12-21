// Ross–Ade game-day sound: a loud, layered stadium mix, everything synthesized (no samples, no copyrighted audio).
//  * crowd voices are rendered once, off the main thread, with OfflineAudioContexts: dozens of formant-filtered
//    "voices" (glottal saw -> F1/F2/F3 band-passes, syllable envelopes, pitch contours) make a looping murmur, a
//    shouting/cheering bed and a boo bed, plus one-shot "BOI-LER" / "UP!" shouts, an "awww" groan, a rising "ooooh"
//    and stadium-PA phrases. Drum / clap / stomp / key-jingle / bell samples are synthesized into AudioBuffers in JS.
//  * live layers: murmur L/R, cheer L/R, a pink-noise roar wash, a low stomp rumble, nearby voices when you sit in
//    the stands, the visitors' pocket, key jingling on Indiana third downs, fan whistles, stomps, crowd claps,
//    "Boiler Up!" call-and-response chants, boos, groans, the PA with its slap-back echo, the referee's whistle, the
//    Boilermaker Special's whistle and bell, the big drum, and the All-American Marching Band: a drumline cadence,
//    a short fanfare riff, and an original march-style fight song (16 bars in B-flat: melody, harmony, afterbeats,
//    sousaphones, bass drum, snare, cymbals) locked to the marching beat the band animates on.
//  * everything goes stadium mix -> distance gain -> occlusion/air low-pass -> ctx.audio.sfx (so the volume setting
//    and mute apply). A generated bowl impulse (early reflections off the stands + a long tail) gives the space.
//    Outside the bowl and below its rim the mix is muffled; far away only a dull roar carries; hidden tab, an
//    interior, or the game not visible => silent (beds are stopped after a while).
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ============================================================================================ offline voice rendering
// vowel formants (adult male; female voices scale by ~1.16)
const VOW = {
  a: [730, 1090, 2440], e: [530, 1840, 2480], i: [300, 2250, 2950], o: [570, 840, 2410], u: [320, 900, 2240],
  uh: [640, 1190, 2390], ae: [660, 1720, 2410], er: [490, 1350, 1690], aw: [600, 900, 2450],
};
const VKEYS = ['a', 'e', 'i', 'o', 'u', 'uh', 'ae', 'er', 'aw'];
const LOOPX = 0.8; // extra seconds rendered for loop crossfades

// voices: [{ fs, pan, segs: [{ t0, t1, v0, v1?, p0, p1, a, att?, rel?, wob? }] }]
async function renderVoices(sr, seconds, voices, { loop = false, telephone = false, seed = 7 } = {}) {
  const total = seconds + (loop ? LOOPX : 0), len = Math.ceil(sr * total);
  const oc = new OfflineAudioContext(2, len, sr);
  const R = rng(seed);
  const bus = oc.createGain();
  if (telephone) {
    const hp = oc.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 380;
    const pk = oc.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 2200; pk.gain.value = 6; pk.Q.value = 0.8;
    const lp = oc.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600;
    bus.connect(hp); hp.connect(pk); pk.connect(lp); lp.connect(oc.destination);
  } else bus.connect(oc.destination);
  for (const v of voices) {
    if (!v.segs.length) continue;
    const o = oc.createOscillator(); o.type = 'sawtooth';
    const env = oc.createGain(); env.gain.value = 0;
    const pan = oc.createStereoPanner(); pan.pan.value = v.pan;
    const Q = [5, 9, 12], G = [1, 0.6, 0.3];
    const F = [];
    for (let k = 0; k < 3; k++) {
      const f = oc.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = Q[k];
      const g = oc.createGain(); g.gain.value = G[k];
      o.connect(f); f.connect(g); g.connect(env); F.push(f);
    }
    // a little breath: shared-ish noise through the F2 filter gives shouts an edge
    env.connect(pan); pan.connect(bus);
    o.frequency.setValueAtTime(v.segs[0].p0, 0);
    for (const s of v.segs) {
      const att = s.att ?? 0.03, rel = s.rel ?? 0.05, t0 = s.t0, t1 = Math.min(s.t1, total - 0.01);
      if (t1 <= t0 + 0.02) continue;
      env.gain.setValueAtTime(0, t0); env.gain.linearRampToValueAtTime(s.a, t0 + att);
      env.gain.setValueAtTime(s.a, Math.max(t0 + att, t1 - rel)); env.gain.linearRampToValueAtTime(0, t1);
      o.frequency.setValueAtTime(s.p0, t0);
      if (s.wob) {
        const n = Math.max(1, Math.floor((t1 - t0) / 0.09));
        for (let k = 1; k <= n; k++) { const u = k / n; o.frequency.linearRampToValueAtTime((s.p0 + (s.p1 - s.p0) * u) * (1 + (R() - 0.5) * s.wob), t0 + (t1 - t0) * u); }
      } else o.frequency.linearRampToValueAtTime(s.p1, t1);
      const v1 = s.v1 || s.v0;
      for (let k = 0; k < 3; k++) { F[k].frequency.setValueAtTime(s.v0[k] * v.fs, t0); F[k].frequency.linearRampToValueAtTime(v1[k] * v.fs, t1); }
    }
    o.start(0); o.stop(total);
  }
  const buf = await oc.startRendering();
  return finishBuffer(buf, seconds, sr, loop);
}
// normalise, and for loops fold the extra tail over the head (equal-power crossfade) so the loop point is seamless
function finishBuffer(buf, seconds, sr, loop) {
  const n = loop ? Math.floor(seconds * sr) : buf.length, X = loop ? buf.length - n : 0;
  const out = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr });
  let peak = 1e-6;
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i])); }
  const k = 0.9 / peak;
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch), o = out.getChannelData(ch);
    for (let i = 0; i < n; i++) o[i] = d[i] * k;
    for (let i = 0; i < X; i++) { const u = i / X; o[i] = (o[i] * Math.sin(u * Math.PI / 2) + d[n + i] * k * Math.cos(u * Math.PI / 2)); }
  }
  return out;
}

// ---- voice generators
const sex = (R) => (R() < 0.55 ? { fs: 1, f0: 100 + R() * 45 } : { fs: 1.16, f0: 180 + R() * 60 });
function babbleVoices(n, seconds, seed) {
  const R = rng(seed), out = [];
  for (let i = 0; i < n; i++) {
    const s = sex(R), segs = []; let t = R() * 1.5;
    while (t < seconds + LOOPX - 0.3) {
      const k = 3 + Math.floor(R() * 8), base = s.f0 * (0.95 + R() * 0.2), amp = 0.35 + R() * 0.65;
      for (let j = 0; j < k && t < seconds + LOOPX - 0.3; j++) {
        const d = 0.09 + R() * 0.16, u = j / k, p = base * (1.12 - 0.25 * u) * (1 + (R() - 0.5) * 0.14);
        const v0 = VOW[VKEYS[Math.floor(R() * VKEYS.length)]], v1 = VOW[VKEYS[Math.floor(R() * VKEYS.length)]];
        segs.push({ t0: t, t1: t + d, v0, v1, p0: p, p1: p * (0.94 + R() * 0.1), a: amp * (0.6 + R() * 0.4), att: 0.02, rel: 0.035 });
        t += d + 0.02 + R() * 0.05;
      }
      t += 0.35 + R() * 1.4;
    }
    out.push({ fs: s.fs, pan: (R() * 2 - 1) * 0.9, segs });
  }
  return out;
}
function cheerVoices(n, seconds, seed, hi = 1) {
  const R = rng(seed), out = [];
  for (let i = 0; i < n; i++) {
    const male = R() < 0.55, fs = male ? 1 : 1.16, f0 = (male ? 170 + R() * 120 : 300 + R() * 200) * hi, segs = [];
    let t = R() * 0.6;
    while (t < seconds + LOOPX - 0.2) {
      const d = 0.5 + R() * 1.8, kind = R();
      const v0 = kind < 0.35 ? VOW.e : kind < 0.6 ? VOW.u : kind < 0.85 ? VOW.a : VOW.o, v1 = kind < 0.35 ? VOW.a : v0;
      const p0 = f0 * (0.85 + R() * 0.2), p1 = kind > 0.35 && kind < 0.6 ? p0 * (1.25 + R() * 0.25) : p0 * (0.85 + R() * 0.3);
      segs.push({ t0: t, t1: t + d, v0, v1, p0, p1, a: 0.55 + R() * 0.45, att: 0.06 + R() * 0.08, rel: 0.2 + R() * 0.2, wob: 0.06 });
      t += d + 0.06 + R() * 0.45;
    }
    out.push({ fs, pan: (R() * 2 - 1) * 0.95, segs });
  }
  return out;
}
function booVoices(n, seconds, seed) {
  const R = rng(seed), out = [];
  for (let i = 0; i < n; i++) {
    const male = R() < 0.7, fs = male ? 1 : 1.16, f0 = male ? 95 + R() * 60 : 175 + R() * 60, segs = [];
    let t = R() * 0.5;
    while (t < seconds + LOOPX - 0.2) {
      const d = 0.9 + R() * 1.6;
      segs.push({ t0: t, t1: t + d, v0: VOW.u, v1: VOW.o, p0: f0 * (1 + R() * 0.1), p1: f0 * (0.8 + R() * 0.1), a: 0.5 + R() * 0.5, att: 0.15, rel: 0.35, wob: 0.03 });
      t += d + 0.1 + R() * 0.3;
    }
    out.push({ fs, pan: (R() * 2 - 1) * 0.95, segs });
  }
  return out;
}
// one-shot shouts: everyone together with a little timing spread
function shoutVoices(n, seed, kind) {
  const R = rng(seed), out = [];
  for (let i = 0; i < n; i++) {
    const male = R() < 0.6, fs = male ? 1 : 1.16, f0 = male ? 185 + R() * 95 : 320 + R() * 130;
    const t0 = 0.05 + R() * 0.035 + (R() - 0.5) * 0.05, segs = [];
    if (kind === 'boiler') {
      segs.push({ t0, t1: t0 + 0.25, v0: VOW.o, v1: VOW.i, p0: f0, p1: f0 * 1.08, a: 1, att: 0.012, rel: 0.03 });
      segs.push({ t0: t0 + 0.28, t1: t0 + 0.66, v0: VOW.er, v1: VOW.er, p0: f0 * 1.03, p1: f0 * 0.84, a: 0.9, att: 0.035, rel: 0.14 });
    } else if (kind === 'up') {
      segs.push({ t0, t1: t0 + 0.26, v0: VOW.uh, v1: VOW.a, p0: f0 * 1.1, p1: f0 * 1.02, a: 1, att: 0.01, rel: 0.012 });
    } else if (kind === 'aww') {
      const s = t0 + R() * 0.15, d = 1.1 + R() * 0.7;
      segs.push({ t0: s, t1: s + d, v0: VOW.a, v1: VOW.aw, p0: f0 * 1.1, p1: f0 * 0.68, a: 0.8 + R() * 0.2, att: 0.1, rel: 0.5, wob: 0.03 });
    } else if (kind === 'ooh') {
      const s = t0 + R() * 0.25, d = 1.7 + R() * 0.5;
      segs.push({ t0: s, t1: s + d, v0: VOW.o, v1: VOW.u, p0: f0 * 0.8, p1: f0 * 1.3, a: 0.8 + R() * 0.2, att: 0.5, rel: 0.25, wob: 0.03 });
    } else if (kind === 'hey') {
      segs.push({ t0, t1: t0 + 0.3, v0: VOW.e, v1: VOW.i, p0: f0 * 1.15, p1: f0 * 1.05, a: 1, att: 0.015, rel: 0.08 });
    }
    out.push({ fs, pan: (R() * 2 - 1) * 0.9, segs });
  }
  return out;
}
// stadium PA: one announcer voice, announcer prosody, emphatic last word
function paVoice(seed) {
  const R = rng(seed), segs = []; let t = 0.05; const f0 = 102 + R() * 16;
  const k = 7 + Math.floor(R() * 6);
  for (let j = 0; j < k; j++) {
    const last = j >= k - 2, d = last ? 0.32 + R() * 0.2 : 0.1 + R() * 0.15, u = j / k;
    const p = f0 * (last ? (j === k - 1 ? 1.35 : 1.5) : 1.15 - 0.2 * u + (R() - 0.5) * 0.15);
    const v0 = VOW[VKEYS[Math.floor(R() * VKEYS.length)]];
    segs.push({ t0: t, t1: t + d, v0, v1: VOW[VKEYS[Math.floor(R() * VKEYS.length)]], p0: p, p1: last ? p * 0.8 : p * 0.95, a: last ? 1 : 0.65 + R() * 0.3, att: 0.015, rel: 0.04, wob: last ? 0.02 : 0 });
    t += d + (last ? 0.12 : 0.025 + R() * 0.07) + (j === Math.floor(k / 2) ? 0.2 : 0);
  }
  return { voices: [{ fs: 1, pan: 0, segs }], len: t + 0.2 };
}

// ============================================================================================ JS-synthesized samples
function makeBuf(ac, sec, ch, fill) {
  const n = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(ch, n, ac.sampleRate);
  for (let c = 0; c < ch; c++) fill(b.getChannelData(c), ac.sampleRate, c);
  return b;
}
function synthSamples(ac) {
  const R = rng(99), S = {};
  // snare: band-limited noise burst + short pitched body
  S.snare = makeBuf(ac, 0.26, 1, (d, sr) => { let lp = 0, hp = 0, px = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, w = R() * 2 - 1; lp += (w - lp) * 0.55; hp = 0.92 * (hp + lp - px); px = lp; d[i] = hp * Math.exp(-t / 0.06) * 0.9 + Math.sin(2 * Math.PI * 190 * t * (1 - t * 0.6)) * Math.exp(-t / 0.028) * 0.55; } });
  S.rim = makeBuf(ac, 0.12, 1, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = ((R() * 2 - 1) * 0.7 + Math.sin(2 * Math.PI * 1650 * t) * 0.6) * Math.exp(-t / 0.012); } });
  S.tenor = [392, 330, 262, 220].map((f) => makeBuf(ac, 0.3, 1, (d, sr) => { let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, fr = f * (1 - 0.07 * Math.min(1, t / 0.08)); ph += 2 * Math.PI * fr / sr; d[i] = (Math.sin(ph) * 0.8 + Math.sin(ph * 2.3) * 0.15) * Math.exp(-t / 0.13) + (R() * 2 - 1) * Math.exp(-t / 0.006) * 0.5; } }));
  S.bass = [98, 82, 69, 58, 49].map((f) => makeBuf(ac, 0.5, 1, (d, sr) => { let ph = 0, lp = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, fr = f * (1 - 0.18 * Math.min(1, t / 0.06)); ph += 2 * Math.PI * fr / sr; lp += ((R() * 2 - 1) - lp) * 0.2; d[i] = Math.sin(ph) * Math.exp(-t / 0.22) + lp * Math.exp(-t / 0.01) * 0.6; } }));
  S.bigDrum = makeBuf(ac, 2.2, 1, (d, sr) => { let ph = 0, lp = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, fr = 44 * (1 - 0.15 * Math.min(1, t / 0.15)); ph += 2 * Math.PI * fr / sr; lp += ((R() * 2 - 1) - lp) * 0.06; d[i] = (Math.sin(ph) + 0.35 * Math.sin(ph * 1.58) + 0.2 * Math.sin(ph * 2.13)) * Math.exp(-t / 0.65) * Math.min(1, t / 0.004) + lp * Math.exp(-t / 0.05) * 1.6; } });
  S.crash = makeBuf(ac, 1.8, 2, (d, sr) => { let hp = 0, px = 0; const fr = [5310, 6870, 8130, 9970, 4420]; for (let i = 0; i < d.length; i++) { const t = i / sr, w = R() * 2 - 1; hp = 0.75 * (hp + w - px); px = w; let m = 0; for (let k = 0; k < fr.length; k++) m += Math.sign(Math.sin(2 * Math.PI * fr[k] * t + k)) * 0.06; d[i] = (hp * 0.7 + m) * Math.exp(-t / 0.55) * Math.min(1, t / 0.002); } });
  // a crowd clap: ~90 hands within a few tens of ms, stereo spread
  S.claps = makeBuf(ac, 0.45, 2, (d, sr) => { for (let k = 0; k < 90; k++) { const t0 = 0.02 + Math.abs((R() + R() + R() - 1.5) * 0.05), a = 0.25 + R() * 0.75, f = 0.3 + R() * 0.5; const i0 = Math.floor(t0 * sr); let lp = 0, px = 0, hp = 0; for (let i = 0; i < sr * 0.03 && i0 + i < d.length; i++) { const w = R() * 2 - 1; lp += (w - lp) * f; hp = 0.85 * (hp + lp - px); px = lp; d[i0 + i] += hp * a * Math.exp(-i / sr / 0.006) * 0.12; } } });
  // bleacher stomp: low thump + rattle of the aluminium benches
  S.stomp = makeBuf(ac, 0.5, 2, (d, sr, c) => { let ph = 0, lp = 0, bp = 0, bp2 = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; ph += 2 * Math.PI * 52 * (1 - 0.3 * Math.min(1, t / 0.1)) / sr; const w = R() * 2 - 1; lp += (w - lp) * 0.04; bp += (w - bp) * 0.35; bp2 += (bp - bp2) * 0.35; d[i] = Math.sin(ph) * Math.exp(-t / 0.11) * 0.9 + lp * Math.exp(-t / 0.06) * 2 + (bp - bp2) * Math.exp(-((t - 0.01 - c * 0.005) ** 2) / 0.0008) * 0.6; } });
  // jingling keys (lots of them): metallic pings + hiss, loopable bed
  S.keys = makeBuf(ac, 2.0, 2, (d, sr) => { let hp = 0, px = 0; for (let i = 0; i < d.length; i++) { const w = R() * 2 - 1; hp = 0.5 * (hp + w - px); px = w; d[i] = hp * 0.06 * (0.6 + 0.4 * Math.sin(i / sr * 23)); } for (let k = 0; k < 260; k++) { const t0 = R() * 1.95, f = 3000 + R() * 6000, a = 0.05 + R() * 0.1, i0 = Math.floor(t0 * sr); for (let i = 0; i < sr * 0.05 && i0 + i < d.length; i++) d[i0 + i] += Math.sin(2 * Math.PI * f * i / sr) * a * Math.exp(-i / sr / 0.012); } });
  // locomotive bell (the Boilermaker Special)
  S.bell = makeBuf(ac, 1.6, 1, (d, sr) => { const P = [[1, 1], [2.0, 0.6], [2.76, 0.45], [5.4, 0.25], [8.9, 0.1]]; for (let i = 0; i < d.length; i++) { const t = i / sr; let v = 0; for (const [m, a] of P) v += Math.sin(2 * Math.PI * 520 * m * t) * a * Math.exp(-t / (0.9 / m)); d[i] = v * 0.35 * Math.min(1, t / 0.002); } });
  // pink noise (stereo) for the roar wash
  S.pink = makeBuf(ac, 4, 2, (d) => { let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < d.length; i++) { const w = R() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16; } });
  S.brown = makeBuf(ac, 3, 1, (d) => { let l = 0; for (let i = 0; i < d.length; i++) { l = (l + 0.02 * (R() * 2 - 1)) / 1.02; d[i] = l * 3.5; } });
  return S;
}
// the bowl: early reflections off the stands, slap-back off the far side, long darkening tail
function stadiumIR(ac) {
  const R = rng(1924), sr = ac.sampleRate, n = Math.floor(sr * 3.0), b = ac.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let k = 0; k < 18; k++) {
      const t = 0.012 + R() * 0.17, a = (0.5 + R() * 0.5) * Math.exp(-t * 7) * 0.9, i0 = Math.floor(t * sr);
      for (let i = 0; i < 90 && i0 + i < n; i++) d[i0 + i] += (R() * 2 - 1) * a * Math.exp(-i / 30);
    }
    for (const [t, a] of [[0.29 + ch * 0.02, 0.32], [0.47 - ch * 0.03, 0.22], [0.71, 0.12]]) {
      const i0 = Math.floor(t * sr); let lp = 0;
      for (let i = 0; i < sr * 0.03 && i0 + i < n; i++) { lp += ((R() * 2 - 1) - lp) * 0.3; d[i0 + i] += lp * a * Math.exp(-i / sr / 0.01); }
    }
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, c = 0.6 - 0.5 * Math.min(1, t / 2.2);
      lp += ((R() * 2 - 1) - lp) * c;
      d[i] += lp * Math.exp(-t * 2.3) * Math.min(1, t / 0.06) * 0.35;
    }
  }
  return b;
}

// ============================================================================================ band music (original)
// 16-bar march in B-flat, 4 beats a bar, locked to the band's marching beat (150 bpm). [beat, length, midi]
const MEL = [
  [0, 1.5, 70], [1.5, 0.5, 72], [2, 1, 74], [3, 1, 70], [4, 2, 77], [6, 1, 74], [7, 1, 70],
  [8, 1.5, 75], [9.5, 0.5, 74], [10, 1, 72], [11, 1, 69], [12, 2, 70], [14, 1, 65], [15, 1, 65],
  [16, 1.5, 70], [17.5, 0.5, 72], [18, 1, 74], [19, 1, 77], [20, 2, 79], [22, 1, 77], [23, 1, 75],
  [24, 1, 75], [25, 1, 79], [26, 1, 77], [27, 1, 69], [28, 2, 70],
  [32, 1, 74], [33, 0.5, 74], [33.5, 0.5, 74], [34, 1, 75], [35, 1, 77], [36, 1.5, 79], [37.5, 0.5, 77], [38, 1, 75], [39, 1, 74],
  [40, 1, 72], [41, 0.5, 72], [41.5, 0.5, 72], [42, 1, 74], [43, 1, 75], [44, 2, 77], [46, 1, 69], [47, 1, 72],
  [48, 1.5, 82], [49.5, 0.5, 81], [50, 1, 79], [51, 1, 77], [52, 1, 75], [53, 1, 79], [54, 1, 75], [55, 1, 72],
  [56, 1, 74], [57, 1, 77], [58, 1, 75], [59, 1, 72], [60, 2, 70],
];
const CH = ['Bb', 'Bb', 'Bb', 'Bb', 'Eb', 'F7', 'Bb', 'F7', 'Bb', 'Bb', 'Eb', 'Eb', 'Cm', 'F7', 'Bb', 'Bb',
  'Bb', 'Bb', 'Eb', 'Eb', 'F7', 'F7', 'F7', 'F7', 'Bb', 'Bb', 'Eb', 'Cm', 'Bb', 'F7', 'Bb', 'Bb'];
const CHORD = { Bb: { root: 34, pcs: [10, 2, 5], tones: [58, 62, 65] }, Eb: { root: 39, pcs: [3, 7, 10], tones: [58, 63, 67] },
  F7: { root: 41, pcs: [5, 9, 0, 3], tones: [57, 63, 65] }, Cm: { root: 36, pcs: [0, 3, 7], tones: [55, 60, 63] } };
const STABS = [30, 62];
const SONG_BEATS = 64;
// harmony (trombones / baritones): the highest chord tone at least a minor third under the melody
const HARM = MEL.map(([b, d, m]) => {
  const ch = CHORD[CH[Math.floor(b / 2)]];
  for (let h = m - 3; h > m - 12; h--) if (ch.pcs.includes(((h % 12) + 12) % 12)) return [b, d, h];
  return [b, d, m - 5];
});
// short fanfare riff after first downs (original)
const RIFF = [[0, 0.5, 65], [0.5, 0.5, 70], [1, 0.5, 74], [1.5, 1.5, 77], [3.5, 0.5, 74], [4, 2.5, 77]];
// drumline cadence, 2 bars of 16ths (original). snare: A accent, x tap, g ghost, r roll; tenors 1-4; basses 1-5
const CAD = {
  sn: 'A.xgA.xg.xA.A.xx' + 'A.xgA.xgxxA.Arrr',
  te: '....1.2.3...4321' + '1.2.3.4.1234....',
  ba: '1...3.2.1...5.4.' + '1.1.3.2.1...5432',
  cy: 'C...c.......c...' + '....c.......C...',
};

// ============================================================================================ engine
/** everything generated sample by sample; runs on a worker (js/core/synth.js) */
export const synth = (ac) => ({ ir: stadiumIR(ac), S: synthSamples(ac) });

export function createStadiumAudio(ctx) {
  let A = null, loading = false, idleT = 0, made = null, making = false;
  const R = rng(5150);
  const st0 = { ex: 0, cheer: 0, boo: 0, awayC: 0, keys: 0, chantCD: 12, whistleCD: 2, stompT: 0, mode: 'none', want: 'none',
    modeStart: 0, schedB: -1, songBar: 0, riffQ: false, duck: 1, pendingTD: 0 };
  const S = st0;

  const ensure = () => {
    const au = ctx.audio; if (!au || !au.ac || !au.sfx || au.ac.state !== 'running') return null;
    if (A) return A;
    const ac = au.ac;
    if (!made) {
      if (!making) { making = true; import('../core/synth.js').then((m) => m.synthOffThread(ac, import.meta.url)).then((r) => { made = r; }).catch((e) => console.warn('[gameday] sound synthesis failed', e)); }
      return null;
    }
    const g = (v = 1) => { const n = ac.createGain(); n.gain.value = v; return n; };
    // ---- output chain: mix -> (dry + bowl reverb) -> distance gain -> occlusion low-pass -> sfx bus
    const out = g(0), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000; lp.Q.value = 0.4;
    const lowShelf = ac.createBiquadFilter(); lowShelf.type = 'lowshelf'; lowShelf.frequency.value = 160; lowShelf.gain.value = 0;
    out.connect(lp); lp.connect(lowShelf); lowShelf.connect(au.sfx);
    const mix = g(1), dry = g(1), wet = g(0.3), conv = ac.createConvolver(); conv.buffer = made.ir;
    mix.connect(dry); dry.connect(out); mix.connect(wet); wet.connect(conv); conv.connect(out);
    const near = g(1); near.connect(out); // close sounds (your own section) skip most of the reverb
    const panner = (dest, p = 0) => { const n = ac.createStereoPanner(); n.pan.value = p; n.connect(dest); return n; };
    // ---- band bus (positional pan) and PA bus (slap-back echoes from the far stands)
    const bandG = g(0), bandPan = panner(mix); bandG.connect(bandPan);
    const bandIn = g(1); bandIn.connect(bandG);
    const vib = ac.createOscillator(); vib.frequency.value = 5.2; const vibG = g(9); vib.connect(vibG); vib.start();
    const paG = g(0.9), paPan = panner(mix, 0); paG.connect(paPan);
    const paD1 = ac.createDelay(1.5); paD1.delayTime.value = 0.23; const paFb = g(0.38), paLp = ac.createBiquadFilter(); paLp.type = 'lowpass'; paLp.frequency.value = 2200;
    paG.connect(paD1); paD1.connect(paLp); paLp.connect(paFb); paFb.connect(paD1); paLp.connect(paPan);
    const fieldPan = panner(mix, 0), fieldG = g(1); fieldG.connect(fieldPan);
    const S_ = made.S;
    // the game loop stops in a hidden tab, so silence the stadium straight from the visibility event
    document.addEventListener('visibilitychange', () => { if (document.hidden && A) A.out.gain.setTargetAtTime(0, ac.currentTime, 0.05); });
    A = { ac, au, out, lp, lowShelf, mix, dry, wet, near, bandG, bandPan, bandIn, vibG, paG, paPan, fieldG, fieldPan, panner, S: S_, beds: null, V: {}, g };
    // crowd voices render in the background (OfflineAudioContext), then the beds start
    if (!loading) {
      loading = true;
      (async () => {
        const sr = 22050, V = A.V;
        try {
          V.babble = await renderVoices(sr, 8, babbleVoices(34, 8, 11), { loop: true, seed: 1 });
          V.cheer = await renderVoices(sr, 6, cheerVoices(38, 6, 12), { loop: true, seed: 2 });
          V.cheer2 = await renderVoices(sr, 5, cheerVoices(30, 5, 21, 1.12), { loop: true, seed: 3 });
          V.boo = await renderVoices(sr, 4, booVoices(30, 4, 13), { loop: true, seed: 4 });
          V.boiler = await renderVoices(sr, 1.0, shoutVoices(34, 14, 'boiler'));
          V.up = await renderVoices(sr, 0.55, shoutVoices(34, 15, 'up'));
          V.hey = await renderVoices(sr, 0.55, shoutVoices(30, 19, 'hey'));
          V.aww = await renderVoices(sr, 2.4, shoutVoices(32, 16, 'aww'));
          V.ooh = await renderVoices(sr, 2.6, shoutVoices(32, 17, 'ooh'));
          V.pa = [];
          for (let k = 0; k < 4; k++) { const p = paVoice(30 + k); V.pa.push(await renderVoices(sr, p.len, p.voices, { telephone: true })); }
          V.ready = true;
          console.info('[gameday] stadium audio voices rendered');
        } catch (e) { console.warn('[gameday] crowd voice render failed', e); }
      })();
    }
    return A;
  };

  // ---------------------------------------------------------------------------------------- beds
  const startBeds = (a) => {
    if (a.beds || !a.V.ready) return;
    const { ac, g, panner, mix, near, S: X, V } = a;
    const loop = (buf, rate, dest, off = 0) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.connect(dest); s.start(ac.currentTime + 0.02, off % buf.duration); return s; };
    const B = { src: [] };
    // murmur: two decorrelated babble loops, wide
    B.mur = g(0); B.mur.connect(mix);
    B.src.push(loop(V.babble, 1.0, panner(B.mur, -0.55)), loop(V.babble, 0.93, panner(B.mur, 0.55), 3.1), loop(V.babble, 1.07, B.mur, 5.3));
    // cheering / shouting bed
    B.ch = g(0); const chF = ac.createBiquadFilter(); chF.type = 'peaking'; chF.frequency.value = 1500; chF.Q.value = 0.7; chF.gain.value = 0; B.chF = chF;
    chF.connect(mix); B.ch.connect(chF);
    B.src.push(loop(V.cheer, 1.0, panner(B.ch, -0.6)), loop(V.cheer2, 1.0, panner(B.ch, 0.6), 1.7), loop(V.cheer, 1.09, B.ch, 2.9));
    // roar wash: pink noise through a moving band-pass
    B.wash = g(0); B.washF = ac.createBiquadFilter(); B.washF.type = 'bandpass'; B.washF.Q.value = 0.55; B.washF.frequency.value = 600;
    B.washF.connect(B.wash); B.wash.connect(mix);
    B.src.push(loop(X.pink, 1, B.washF));
    // low rumble (stomping, bouncing stands)
    B.rum = g(0); B.rumF = ac.createBiquadFilter(); B.rumF.type = 'lowpass'; B.rumF.frequency.value = 140; B.rumF.connect(B.rum); B.rum.connect(mix);
    B.src.push(loop(X.brown, 1, B.rumF));
    // your own section: close voices, less reverb, brighter
    B.near = g(0); const nHp = ac.createBiquadFilter(); nHp.type = 'highpass'; nHp.frequency.value = 220; nHp.connect(B.near); B.near.connect(near);
    B.src.push(loop(V.cheer2, 1.04, panner(nHp, -0.35), 0.6), loop(V.babble, 1.12, panner(nHp, 0.4), 2.2));
    // the visitors' pocket (pan follows its direction)
    B.away = g(0); B.awayPan = panner(mix, 0); const awF = ac.createBiquadFilter(); awF.type = 'lowpass'; awF.frequency.value = 2600; awF.connect(B.away); B.away.connect(B.awayPan);
    B.src.push(loop(V.cheer2, 0.97, awF, 2.4));
    // boos
    B.boo = g(0); B.boo.connect(mix); B.src.push(loop(V.boo, 1, B.boo));
    // keys jingling (third downs)
    B.keys = g(0); B.keys.connect(mix); B.src.push(loop(X.keys, 1, B.keys));
    a.beds = B;
  };
  const stopBeds = (a) => { if (!a.beds) return; for (const s of a.beds.src) { try { s.stop(); } catch { /* */ } s.disconnect(); } for (const k of ['mur', 'ch', 'chF', 'wash', 'washF', 'rum', 'rumF', 'near', 'away', 'awayPan', 'boo', 'keys']) a.beds[k].disconnect(); a.beds = null; };

  // ---------------------------------------------------------------------------------------- one-shots
  const play = (a, buf, t, gain, dest, rate = 1) => {
    if (!buf) return null;
    const s = a.ac.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    const gg = a.ac.createGain(); gg.gain.value = gain; s.connect(gg); gg.connect(dest); s.start(t); s.onended = () => gg.disconnect();
    return gg;
  };
  const shout = (a, buf, t, gain, pan, rate = 1) => play(a, buf, t, gain, a.panner(a.mix, pan), rate);
  const swell = (a, buf, t, gain, pan, dur, rate = 1) => { // looped buffer with a swell envelope (roars, boos)
    if (!buf) return;
    const s = a.ac.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
    const gg = a.ac.createGain(); gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(gain, t + 0.35); gg.gain.setTargetAtTime(0, t + dur * 0.45, dur * 0.25);
    s.connect(gg); gg.connect(a.panner(a.mix, pan)); s.start(t, R() * buf.duration); s.stop(t + dur * 1.6); s.onended = () => gg.disconnect();
  };
  const refWhistle = (a, t, k) => {
    const { ac } = a, o = ac.createOscillator(), fm = ac.createOscillator(), fg = ac.createGain(), gg = ac.createGain();
    o.frequency.value = 2950 + R() * 200; fm.frequency.value = 30 + R() * 6; fg.gain.value = 190; fm.connect(fg); fg.connect(o.frequency);
    const v = 0.09 * k;
    gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(v, t + 0.02); gg.gain.setValueAtTime(v, t + 0.24); gg.gain.linearRampToValueAtTime(0, t + 0.28);
    gg.gain.linearRampToValueAtTime(v, t + 0.36); gg.gain.setValueAtTime(v, t + 0.62); gg.gain.linearRampToValueAtTime(0, t + 0.68);
    o.connect(gg); gg.connect(a.fieldG); o.start(t); fm.start(t); o.stop(t + 0.72); fm.stop(t + 0.72);
  };
  const fanWhistle = (a, t, k, pan) => { // two-finger whistle / wolf whistle
    const { ac } = a, o = ac.createOscillator(), gg = ac.createGain(), f0 = 1900 + R() * 900;
    o.type = 'sine'; o.frequency.setValueAtTime(f0 * 0.8, t); o.frequency.linearRampToValueAtTime(f0 * 1.25, t + 0.12);
    if (R() < 0.5) { o.frequency.linearRampToValueAtTime(f0 * 0.75, t + 0.35); o.frequency.linearRampToValueAtTime(f0 * 1.3, t + 0.55); }
    o.frequency.linearRampToValueAtTime(f0, t + 0.8);
    gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(0.03 * k, t + 0.04); gg.gain.setTargetAtTime(0, t + 0.6, 0.08);
    o.connect(gg); gg.connect(a.panner(a.mix, pan)); o.start(t); o.stop(t + 1.1); o.onended = () => gg.disconnect();
  };
  const trainWhistle = (a, t, k, pan) => { // the Boilermaker Special: a three-chime steam whistle
    const { ac } = a, gg = ac.createGain(), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.8;
    gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(0.06 * k, t + 0.12); gg.gain.setValueAtTime(0.06 * k, t + 1.0); gg.gain.linearRampToValueAtTime(0.02 * k, t + 1.15);
    gg.gain.linearRampToValueAtTime(0.06 * k, t + 1.3); gg.gain.setValueAtTime(0.06 * k, t + 2.4); gg.gain.linearRampToValueAtTime(0, t + 2.8);
    bp.connect(gg); gg.connect(a.panner(a.mix, pan));
    for (const f of [349, 440, 523]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.97, t); o.frequency.linearRampToValueAtTime(f, t + 0.15); o.connect(bp); o.start(t); o.stop(t + 2.9); }
    const n = ac.createBufferSource(); n.buffer = a.S.pink; const ng = ac.createGain(); ng.gain.value = 0.5; n.connect(ng); ng.connect(bp); n.start(t); n.stop(t + 2.9);
    for (let k2 = 0; k2 < 6; k2++) play(a, a.S.bell, t + 0.3 + k2 * 0.62, 0.11 * k, a.panner(a.mix, pan));
  };
  const pa = (a, t, k, idx) => { const V = a.V; if (!V.pa) return; play(a, V.pa[idx ?? Math.floor(R() * V.pa.length)], t, 0.55 * k, a.paG); };

  // brass section note: three detuned saws -> brassy envelope filter
  const brass = (a, t, m, dur, vel, bright = 1) => {
    const { ac } = a, f = mtof(m), gg = ac.createGain(), lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 1.1;
    const cut = Math.min(8000, f * (2.5 + 5 * bright));
    lp.frequency.setValueAtTime(f * 1.1, t); lp.frequency.linearRampToValueAtTime(cut, t + 0.045); lp.frequency.setTargetAtTime(cut * 0.6, t + 0.06, 0.18);
    const end = t + dur * 0.92;
    gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(vel, t + 0.03); gg.gain.setTargetAtTime(vel * 0.72, t + 0.05, 0.12);
    gg.gain.setValueAtTime(vel * 0.72, end); gg.gain.linearRampToValueAtTime(0, end + 0.08);
    lp.connect(gg); gg.connect(a.bandIn);
    for (const dt of [-9, 0, 8]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = dt + (R() - 0.5) * 4; a.vibG.connect(o.detune); o.connect(lp); o.start(t); o.stop(end + 0.12); o.onended = () => { a.vibG.disconnect(o.detune); }; }
  };
  const tuba = (a, t, m, dur, vel) => {
    const { ac } = a, f = mtof(m), gg = ac.createGain(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.9;
    gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(vel, t + 0.03); gg.gain.setTargetAtTime(0, t + dur * 0.6, 0.06);
    lp.connect(gg); gg.connect(a.bandIn);
    for (const [ty, dt] of [['sawtooth', 0], ['triangle', 6]]) { const o = ac.createOscillator(); o.type = ty; o.frequency.value = f; o.detune.value = dt; o.connect(lp); o.start(t); o.stop(t + dur + 0.2); }
  };
  const hit = (a, buf, t, v, rate = 1) => play(a, buf, t, v, a.bandIn, rate);

  // schedule band events that fall in (b0, b1] (absolute beats), at ac time t(b)
  const scheduleBand = (a, b0, b1, tOf, crowdK) => {
    const X = a.S;
    const mode = S.mode;
    if (mode === 'none') return;
    const rel0 = b0 - S.modeStart, rel1 = b1 - S.modeStart;
    const inWin = (b) => b >= 0 && b > rel0 && b <= rel1;
    const each = (list, fn, period) => {
      const p0 = Math.floor(rel0 / period), p1 = Math.floor(rel1 / period);
      for (let p = p0; p <= p1; p++) for (const ev of list) { const b = p * period + ev[0]; if (inWin(b)) fn(ev, tOf(b + S.modeStart), b); }
    };
    if (mode === 'fight') {
      each(MEL, ([, d, m], t) => { brass(a, t, m, d / 2.5, 0.07, 1); brass(a, t, m - 12, d / 2.5, 0.03, 0.6); }, SONG_BEATS);
      each(HARM, ([, d, m], t) => brass(a, t, m, d / 2.5, 0.05, 0.7), SONG_BEATS);
      // afterbeats + sousaphones + drums per beat
      const k0 = Math.floor(rel0), k1 = Math.floor(rel1);
      for (let k = k0 + 1; k <= k1; k++) {
        if (k < 0) continue;
        const bb = ((k % SONG_BEATS) + SONG_BEATS) % SONG_BEATS, t = tOf(k + S.modeStart), ch = CHORD[CH[Math.floor(bb / 2)]];
        const stab = STABS.includes(bb);
        if (stab) { for (const m of [...ch.tones, ch.tones[2] + 12, ch.tones[1] + 12]) brass(a, t, m, 0.5, 0.06, 1.2); tuba(a, t, ch.root, 0.5, 0.12); hit(a, X.crash, t, 0.4); hit(a, X.bass[4], t, 0.8); hit(a, X.snare, t, 0.5); continue; }
        if (STABS.includes(bb - 1)) continue; // rest after the stab
        if (bb % 2 === 0) { tuba(a, t, (bb % 4 === 2 && CH[Math.floor(bb / 2)] === CH[Math.floor(bb / 2) - 1]) ? ch.root + 7 : ch.root, 0.35, 0.11); hit(a, X.bass[2], t, 0.55); }
        else { for (const m of ch.tones) brass(a, t, m, 0.18, 0.028, 0.5); hit(a, X.snare, t, 0.32); hit(a, X.crash, t, 0.07, 1.3); if (crowdK > 0) play(a, X.claps, t + 0.01, 0.55 * crowdK, a.mix); }
        hit(a, X.snare, t + 0.2, 0.12); // the "and"
        if (bb === 0 || bb === 32) hit(a, X.crash, t, 0.35);
      }
    } else if (mode === 'riff') {
      for (const [b, d, m] of RIFF) if (inWin(b)) { const t = tOf(b + S.modeStart); brass(a, t, m, d / 2.5, 0.08, 1.1); brass(a, t, m - 12, d / 2.5, 0.05, 0.7); if (b === 1.5 || b === 4) { for (const mm of CHORD.Bb.tones) brass(a, t, mm, d / 2.5, 0.035, 0.8); tuba(a, t, 34, d / 2.5, 0.12); hit(a, X.crash, t, 0.3); hit(a, X.bass[3], t, 0.7); } }
      for (let k = Math.floor(rel0 * 4) + 1; k <= Math.floor(rel1 * 4); k++) if (k < 16 && k > 0) hit(a, X.snare, tOf(k / 4 + S.modeStart), k % 4 === 0 ? 0.35 : 0.13);
    } else if (mode === 'cadence') {
      const k0 = Math.floor(rel0 * 4), k1 = Math.floor(rel1 * 4);
      for (let k = k0 + 1; k <= k1; k++) {
        if (k < 0) continue;
        const i = k % 32, t = tOf(k / 4 + S.modeStart);
        const sn = CAD.sn[i], te = CAD.te[i], ba = CAD.ba[i], cy = CAD.cy[i];
        if (sn === 'A') { hit(a, X.snare, t, 0.4); hit(a, X.rim, t, 0.12); } else if (sn === 'x') hit(a, X.snare, t, 0.24); else if (sn === 'g') hit(a, X.snare, t, 0.08);
        else if (sn === 'r') { hit(a, X.snare, t, 0.16); hit(a, X.snare, t + 0.05, 0.13); }
        if (te !== '.') hit(a, X.tenor[+te - 1], t, 0.3);
        if (ba !== '.') hit(a, X.bass[+ba - 1], t, 0.5);
        if (cy === 'C') hit(a, X.crash, t, 0.22); else if (cy === 'c') hit(a, X.crash, t, 0.07, 1.4);
      }
    }
  };

  // ---------------------------------------------------------------------------------------- public API
  const api = {
    get ready() { return !!(A && A.V.ready); },
    // st: { active, vis (0..1 distance gain), lp (Hz), wet, stand (0..1), inside, panOf(x, z), dist(x, z), home, away, jump, third,
    //       hush, beat, band: mode string, bandX, bandZ, crowdClap, phase, purdueBall }
    update(dt, st) {
      const a = ensure(); if (!a) return;
      const { ac } = a, now = ac.currentTime;
      const on = st.active && !document.hidden;
      // background music ducks inside the stadium (uses audio.js's own duck node; restored when you leave)
      const duck = on ? 1 - 0.8 * st.near : 1;
      if (a.au.mDuck && !document.hidden && Math.abs(duck - S.duck) > 0.01) { S.duck = duck; a.au.mDuck.gain.setTargetAtTime(duck, now, 0.5); }
      if (!on) {
        a.out.gain.setTargetAtTime(0, now, 0.3);
        idleT += dt; if (idleT > 8) stopBeds(a);
        S.schedB = -1;
        return;
      }
      idleT = 0;
      startBeds(a);
      a.out.gain.setTargetAtTime(st.vis, now, 0.25);
      a.lp.frequency.setTargetAtTime(st.lp, now, 0.25);
      a.lowShelf.gain.setTargetAtTime(st.inside ? 0 : 4, now, 0.5);
      a.wet.gain.setTargetAtTime(st.wet, now, 0.4);
      a.dry.gain.setTargetAtTime(st.inside ? 1 : 0.7, now, 0.4);
      // ---- crowd beds
      S.ex += (st.home - S.ex) * Math.min(1, dt * 2.5);
      const ex = S.ex, B = a.beds;
      S.cheer = Math.max(0, S.cheer - dt * 0.12); S.boo = Math.max(0, S.boo - dt * 0.2); S.awayC = Math.max(0, S.awayC - dt * 0.15);
      if (B) {
        const T = 0.2, hush = st.hush ? 0.55 : 1;
        B.mur.gain.setTargetAtTime(0.3 * (1 - 0.45 * ex) * hush + 0.05, now, T);
        const ch = 0.09 + 0.75 * Math.pow(sstep(0.18, 1, ex), 1.25) + 0.25 * st.third + 0.15 * st.jump + 0.5 * S.cheer;
        B.ch.gain.setTargetAtTime(ch * (st.hush ? 0.4 : 1), now, T);
        B.chF.gain.setTargetAtTime(3 * ex, now, 0.5);
        B.wash.gain.setTargetAtTime((0.06 + 0.3 * ex * ex + 0.12 * st.third + 0.25 * S.cheer) * (st.hush ? 0.6 : 1), now, T);
        B.washF.frequency.setTargetAtTime(480 + 900 * ex + 300 * S.cheer, now, 0.4);
        B.rum.gain.setTargetAtTime(0.18 * st.jump + 0.14 * st.third + 0.1 * st.bounce, now, T);
        B.near.gain.setTargetAtTime(st.stand * (0.06 + 0.22 * ex + 0.1 * st.third), now, T);
        const [awPan, awD] = st.panOf(-33, 70); void awD;
        B.awayPan.pan.setTargetAtTime(awPan, now, 0.2);
        B.away.gain.setTargetAtTime(0.02 + 0.3 * st.away * st.away + 0.25 * S.awayC, now, T);
        B.boo.gain.setTargetAtTime(0.45 * S.boo, now, T);
        S.keys += ((st.third > 0.5 ? 1 : 0) - S.keys) * Math.min(1, dt * 1.5);
        B.keys.gain.setTargetAtTime(0.16 * S.keys, now, T);
      }
      // ---- band: pan & distance
      {
        const [p, d] = st.panOf(st.bandX, st.bandZ);
        a.bandPan.pan.setTargetAtTime(p, now, 0.15);
        a.bandG.gain.setTargetAtTime(clamp(55 / (d + 25), 0.25, 1.6), now, 0.2);
        const [pp] = st.panOf(-92, 0); a.paPan.pan.setTargetAtTime(pp * 0.6, now, 0.3);
        const [fp, fd] = st.panOf(st.ballX, st.ballZ); a.fieldPan.pan.setTargetAtTime(fp, now, 0.1);
        a.fieldG.gain.setTargetAtTime(clamp(50 / (fd + 20), 0.25, 1.8), now, 0.15);
      }
      // ---- band mode changes on bar lines; schedule ahead
      const beat = st.beat, ahead = 0.3 * 2.5;
      if (S.schedB < 0 || S.schedB < beat - 2 || S.schedB > beat + 4) S.schedB = beat;
      if (S.mode === 'riff' && beat - S.modeStart > 7) S.riffQ = false;
      S.want = S.riffQ && st.band !== 'fight' ? 'riff' : st.band;
      if (S.want !== S.mode) {
        const bar = S.mode === 'none' ? Math.ceil(beat) : S.modeStart + Math.ceil((beat - S.modeStart) / 4) * 4;
        if (S.mode === 'none' || bar <= beat + ahead) { S.mode = S.want; S.modeStart = S.mode === 'none' ? 0 : Math.max(bar, Math.ceil(beat)); }
      }
      if (S.mode !== 'none' && A.V.ready) {
        const b0 = S.schedB, b1 = beat + ahead;
        if (b1 > b0) scheduleBand(a, b0, b1, (b) => now + 0.04 + Math.max(0, (b - beat) / 2.5), st.crowdClap);
      }
      S.schedB = Math.max(S.schedB, beat + ahead);
      // ---- crowd rhythm: stomps on Indiana third downs, fan whistles, chants
      if (A.V.ready) {
        if (st.third > 0.5) {
          S.stompT -= dt;
          if (S.stompT <= 0) { S.stompT = st.phase === 'set' ? 0.26 : 0.42; play(a, a.S.stomp, now + 0.03, 0.5 + 0.3 * R(), a.mix); if (st.stand > 0.3) play(a, a.S.stomp, now + 0.05, 0.35 * st.stand, a.near); }
        }
        S.whistleCD -= dt;
        if (S.whistleCD <= 0) { S.whistleCD = 0.4 + R() * (5 - 4.3 * Math.max(ex, st.third)); fanWhistle(a, now + 0.02, 0.5 + ex + 0.5 * st.stand * R(), (R() * 2 - 1) * 0.8); }
        S.chantCD -= dt;
        if (S.chantCD <= 0 && S.mode !== 'fight' && !st.hush && st.phase !== 'live') {
          S.chantCD = 22 + R() * 25;
          api.chant(st.purdueBall ? 'boilerUp' : R() < 0.5 ? 'boilerUp' : 'letsGo', st);
        }
        if (S.pendingTD > 0 && now >= S.pendingTD) { S.pendingTD = 0; api.chant('boilerUp', st); }
      }
    },
    riff() { S.riffQ = true; },
    chant(kind, st) {
      const a = A; if (!a || !a.V.ready) return;
      const t0 = a.ac.currentTime + 0.1, [sp] = st.panOf(88, 0), [wp] = st.panOf(10, -70), [ep] = st.panOf(10, 70);
      if (kind === 'boilerUp') {
        // call from the student section, the rest of the stadium answers
        for (let k = 0; k < 4; k++) {
          const t = t0 + k * 2.0;
          shout(a, a.V.boiler, t, 0.75, sp); shout(a, a.V.boiler, t + 0.02, 0.35 * st.stand, 0, 1.03);
          shout(a, a.V.up, t + 0.95, 0.65, wp, 0.98); shout(a, a.V.up, t + 0.97, 0.65, ep, 1.02); shout(a, a.V.up, t + 0.96, 0.4 + 0.4 * st.stand, 0);
        }
      } else {
        // "Boil-ers!" then clap, clap, clap-clap-clap
        for (let k = 0; k < 3; k++) {
          const t = t0 + k * 3.2;
          shout(a, a.V.boiler, t, 0.7, (wp + ep) * 0.3, 1.05);
          for (const c of [1.2, 1.6, 2.0, 2.2, 2.4]) { play(a, a.S.claps, t + c, 0.9, a.panner(a.mix, -0.4)); play(a, a.S.claps, t + c + 0.012, 0.9, a.panner(a.mix, 0.4)); }
        }
      }
    },
    // named crowd / stadium events
    event(name, st, k = 1) {
      const a = ensure(); if (!a || !st.active || document.hidden) return;
      const now = a.ac.currentTime + 0.03, V = a.V;
      switch (name) {
        case 'whistle': refWhistle(a, now, k); break;
        case 'cheer': S.cheer = Math.max(S.cheer, k); swell(a, V.cheer, now, 0.5 * k, 0, 4 + 3 * k); if (k > 0.6) shout(a, V.hey, now + 0.1, 0.4 * k, 0); break;
        case 'groan': shout(a, V.aww, now, 0.7 * k, 0); break;
        case 'boo': S.boo = Math.max(S.boo, k); break;
        case 'ooh': shout(a, V.ooh, now, 0.6 * k, 0); break;
        case 'awayCheer': { S.awayC = Math.max(S.awayC, k); break; }
        case 'pa': pa(a, now + 0.6, k); break;
        case 'firstdown': pa(a, now + 0.4, 1, 1); shout(a, V.hey, now + 2.4, 0.6, 0); S.cheer = Math.max(S.cheer, 0.4); break;
        case 'special': { const [p] = st.panOf(62, 19); trainWhistle(a, now, k, p); break; }
        case 'bigDrum': { const [p] = st.panOf(st.bandX, st.bandZ - 12); play(a, a.S.bigDrum, now, 0.9 * k, a.panner(a.mix, p)); break; }
        case 'td': {
          if (k <= 0.5) { S.boo = 1; S.awayC = 1; shout(a, V.aww, now, 0.8, 0); break; } // visitors scored
          S.cheer = 1.2;
          swell(a, V.cheer, now, 0.75, -0.3, 9); swell(a, V.cheer2, now + 0.1, 0.75, 0.3, 9); shout(a, V.hey, now + 0.2, 0.8, 0);
          if (k > 0.5) {
            { const [p] = st.panOf(st.bandX, st.bandZ - 12); for (let i = 0; i < 3; i++) play(a, a.S.bigDrum, now + i * 0.42, 0.9, a.panner(a.mix, p)); }
            const t = now + 0.4; for (const m of [58, 62, 65, 70, 74, 77]) brass(a, t, m, 0.9, 0.06, 1.3); tuba(a, t, 34, 0.9, 0.14); play(a, a.S.crash, t, 0.5, a.bandIn);
            setTimeout(() => api.event('special', st, 1), 1600);
            pa(a, now + 3.2, 1.1, 2);
            S.pendingTD = now + 26;
          }
          break;
        }
        default: break;
      }
    },
    mute() { if (A) { A.out.gain.setTargetAtTime(0, A.ac.currentTime, 0.3); if (A.au.mDuck && S.duck !== 1 && !document.hidden) { S.duck = 1; A.au.mDuck.gain.setTargetAtTime(1, A.ac.currentTime, 0.5); } } S.mode = 'none'; S.want = 'none'; },
  };
  return api;
}
