// Synthesized soundscape (no audio files): generative ambient music, UI sounds, footsteps,
// bells, fountains, wind/rain beds, birds by day, a distant train horn now and then.

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12); // MIDI -> Hz

// Gentle progression in D major: Dmaj9 – Bm11 – Gmaj7#11 – A6sus (MIDI notes)
const PROG_DAY = [
  { bass: 38, pad: [62, 66, 69, 73, 76] },
  { bass: 35, pad: [62, 66, 69, 71, 76] },
  { bass: 31, pad: [59, 62, 66, 69, 73] },
  { bass: 33, pad: [61, 64, 66, 69, 74] },
];
// Night: darker voicings, Bm9 – Gmaj7 – Em9 – F#sus
const PROG_NIGHT = [
  { bass: 35, pad: [57, 62, 66, 69, 73] },
  { bass: 31, pad: [55, 59, 62, 66, 69] },
  { bass: 28, pad: [55, 59, 62, 66, 71] },
  { bass: 30, pad: [56, 61, 64, 66, 71] },
];
const SCALE = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83]; // D major pentatonic-ish melody pool

export class Audio {
  constructor(settings) {
    this.settings = settings;
    this.ac = null;
    this.night = 0;
    this.musicOn = false;
    this._nextBar = 0;
    this._bar = 0;
    this._birdT = 4;
    this._trainT = 90 + Math.random() * 120;
    this._uiLast = {};
    // UI sounds come in as window events from the menu/HUD
    addEventListener('ui:sfx', (e) => this.ui(e.detail?.name));
    // unlock on the very first gesture so the menu has sound/music too
    const unlock = () => { this.unlock(); removeEventListener('pointerdown', unlock, true); removeEventListener('keydown', unlock, true); };
    addEventListener('pointerdown', unlock, true);
    addEventListener('keydown', unlock, true);
  }

  unlock() {
    if (this.ac) { if (this.ac.state !== 'running') this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ac = (this.ac = new AC());
    // buses: sfx & music -> master -> compressor -> out
    this.comp = ac.createDynamicsCompressor();
    this.comp.threshold.value = -18; this.comp.ratio.value = 3;
    this.comp.connect(ac.destination);
    this.master = ac.createGain(); this.master.gain.value = 1; this.master.connect(this.comp);
    this.sfx = ac.createGain(); this.sfx.gain.value = this.settings.get('volume') ?? 0.6; this.sfx.connect(this.master);
    this.music = ac.createGain(); this.music.gain.value = 0; this.music.connect(this.master);
    this.settings.onChange((k, v) => {
      if (k === 'volume') this.sfx.gain.setTargetAtTime(v, ac.currentTime, 0.05);
      if (k === 'music') this.music.gain.setTargetAtTime(v * 0.55, ac.currentTime, 0.3);
    });
    // reverb (generated impulse) shared by music + bells
    this.reverb = ac.createConvolver();
    this.reverb.buffer = this._impulse(3.8, 2.6);
    this.revSend = ac.createGain(); this.revSend.gain.value = 0.9;
    this.revSend.connect(this.reverb); this.reverb.connect(this.master);
    // noise buffers
    const len = ac.sampleRate * 2;
    const brown = ac.createBuffer(1, len, ac.sampleRate), bd = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; bd[i] = last * 3.5; }
    const white = ac.createBuffer(1, len, ac.sampleRate), wd = white.getChannelData(0);
    for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1;
    this.brown = brown; this.white = white;
    this.wind = this._bed(brown, 'lowpass', 380, 0);
    this.rain = this._bed(white, 'lowpass', 2600, 0);
    this.water = this._bed(white, 'bandpass', 1200, 0, 0.7);
    // gadget beds: jetpack roar (two layers), wind rush at speed, skateboard roll
    this.jetLow = this._bed(brown, 'lowpass', 260, 0, 0.7);
    this.jetHiss = this._bed(white, 'bandpass', 2200, 0, 0.6);
    this.rush = this._bed(white, 'bandpass', 800, 0, 0.4);
    this.roll = this._bed(brown, 'bandpass', 320, 0, 1.2);
    // music fades in
    this.musicOn = true;
    this._nextBar = ac.currentTime + 0.5;
    this.music.gain.setValueAtTime(0, ac.currentTime);
    this.music.gain.linearRampToValueAtTime((this.settings.get('music') ?? 0.35) * 0.55, ac.currentTime + 6);
    this._sched = setInterval(() => this._schedule(), 200);
  }

  _impulse(seconds, decay) {
    const ac = this.ac, n = Math.floor(ac.sampleRate * seconds);
    const b = ac.createBuffer(2, n, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
    }
    return b;
  }

  _bed(buffer, type, freq, gain, q = 0.5) {
    const ac = this.ac, src = ac.createBufferSource(); src.buffer = buffer; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain(); g.gain.value = gain;
    src.connect(f).connect(g).connect(this.sfx); src.start(0, Math.random() * 1.5);
    return g;
  }

  // ------------------------------------------------------------------ music
  _schedule() {
    if (!this.ac || !this.musicOn || this.ac.state !== 'running') return;
    const ac = this.ac;
    const barLen = 60 / 66 * 4; // 66 bpm, 4/4
    while (this._nextBar < ac.currentTime + 1.2) {
      this._playBar(this._nextBar, barLen);
      this._nextBar += barLen;
      this._bar++;
    }
  }

  _playBar(t, len) {
    const night = this.night > 0.5;
    const prog = night ? PROG_NIGHT : PROG_DAY;
    const chord = prog[Math.floor(this._bar / 2) % prog.length];
    const firstOfChord = this._bar % 2 === 0;
    if (firstOfChord) {
      // warm pad: detuned triangles through a slow low-pass swell
      for (const n of chord.pad) this._pad(NOTE(n), t, len * 2, night ? 0.022 : 0.026);
      this._pad(NOTE(chord.bass), t, len * 2, 0.05, 'sine');
      this._pad(NOTE(chord.bass + 12), t, len * 2, 0.018, 'sine');
    }
    // sparse "felt piano" melody: 2–5 notes per bar, chord tones favoured
    const beat = len / 4;
    const count = night ? 2 + (Math.random() < 0.4 ? 1 : 0) : 3 + Math.floor(Math.random() * 3);
    const used = new Set();
    for (let i = 0; i < count; i++) {
      let step = Math.floor(Math.random() * 8);
      while (used.has(step)) step = (step + 3) % 8;
      used.add(step);
      const pool = Math.random() < 0.6 ? chord.pad.map((n) => n + (Math.random() < 0.5 ? 12 : 0)) : SCALE;
      const n = pool[Math.floor(Math.random() * pool.length)] - (night ? 12 : 0);
      this._piano(NOTE(n), t + step * beat / 2 + (Math.random() - 0.5) * 0.03, night ? 0.05 : 0.06);
    }
    // soft shaker-like texture on the off-beats during the day
    if (!night && this._bar % 4 >= 2) for (let b = 0; b < 4; b++) this._tick(t + b * beat + beat / 2, 0.012);
  }

  _pad(f, t, dur, gain, type = 'triangle') {
    const ac = this.ac;
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + dur * 0.35);
    g.gain.linearRampToValueAtTime(gain * 0.8, t + dur * 0.75);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.6);
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(1600, t + dur * 0.5); lp.frequency.linearRampToValueAtTime(700, t + dur);
    lp.connect(g); g.connect(this.music); g.connect(this.revSend);
    for (const det of [-6, 6]) {
      const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det;
      o.connect(lp); o.start(t); o.stop(t + dur + 0.8);
    }
  }

  _piano(f, t, gain) {
    const ac = this.ac;
    const out = ac.createGain(); out.gain.value = gain;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(700, t + 1.2);
    lp.connect(out); out.connect(this.music); out.connect(this.revSend);
    for (const [r, a, d] of [[1, 1, 2.6], [2, 0.35, 1.4], [3, 0.12, 0.8], [4.01, 0.06, 0.5]]) {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(lp); o.start(t); o.stop(t + d + 0.05);
    }
  }

  _tick(t, gain) {
    const ac = this.ac, src = ac.createBufferSource(); src.buffer = this.white;
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6500;
    const g = ac.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    src.connect(hp).connect(g).connect(this.music); src.start(t, Math.random()); src.stop(t + 0.08);
  }

  // ------------------------------------------------------------------ generic one-shots
  _noise(t, { dur = 0.1, gain = 0.1, type = 'bandpass', f0 = 1500, f1 = null, q = 1, bus = null, buffer = null } = {}) {
    const ac = this.ac, src = ac.createBufferSource(); src.buffer = buffer || this.white;
    const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + Math.min(0.01, dur * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(bus || this.sfx); src.start(t, Math.random()); src.stop(t + dur + 0.02);
  }
  _tone(t, f, { dur = 0.15, gain = 0.1, type = 'sine', f1 = null, bus = null, rev = false } = {}) {
    const ac = this.ac, o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus || this.sfx); if (rev) g.connect(this.revSend); o.start(t); o.stop(t + dur + 0.02);
  }

  ui(name) {
    if (!this.ac || this.ac.state !== 'running') return;
    const now = this.ac.currentTime;
    const minGap = { hover: 0.08, flap: 0.05 }[name] ?? 0.03;
    if (now - (this._uiLast[name] || 0) < minGap) return;
    this._uiLast[name] = now;
    switch (name) {
      case 'flap': // split-flap clatter: a short burst of tiny clicks
        for (let i = 0; i < 9; i++) this._noise(now + i * 0.028 + Math.random() * 0.01, { dur: 0.018, gain: 0.05, f0: 2400 + Math.random() * 1500, q: 3 });
        break;
      case 'hover': this._tone(now, 1900, { dur: 0.04, gain: 0.025, type: 'triangle' }); break;
      case 'click':
        this._noise(now, { dur: 0.05, gain: 0.12, f0: 1800, q: 2 });
        this._tone(now, 660, { dur: 0.12, gain: 0.05, type: 'triangle', f1: 880 });
        break;
      case 'toggle': this._noise(now, { dur: 0.03, gain: 0.08, f0: 3000, q: 4 }); break;
      case 'open': this._noise(now, { dur: 0.28, gain: 0.06, f0: 400, f1: 2400, q: 0.8 }); break;
      case 'close': this._noise(now, { dur: 0.24, gain: 0.05, f0: 2200, f1: 400, q: 0.8 }); break;
      case 'map':
        for (let i = 0; i < 5; i++) this._noise(now + i * 0.035, { dur: 0.09, gain: 0.04, f0: 3500 + Math.random() * 2000, type: 'highpass' });
        break;
      default: break;
    }
  }

  // ------------------------------------------------------------------ gameplay sounds
  setBeds(wind, rain) {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    this.wind.gain.setTargetAtTime(wind, t, 1.5);
    this.rain.gain.setTargetAtTime(rain, t, 1.5);
  }
  setGadgetSound(jet, rush, roll) {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    this.jetLow.gain.setTargetAtTime(jet * 0.9, t, jet > 0 ? 0.05 : 0.25);
    this.jetHiss.gain.setTargetAtTime(jet * 0.08, t, jet > 0 ? 0.05 : 0.2);
    this.rush.gain.setTargetAtTime(rush * 0.11, t, 0.3);
    this.roll.gain.setTargetAtTime(roll * 0.35, t, 0.1);
  }
  deploy() { if (this.ac) { const t = this.ac.currentTime; this._noise(t, { dur: 0.45, gain: 0.09, f0: 300, f1: 1800, q: 0.6 }); for (let i = 0; i < 4; i++) this._noise(t + 0.05 + i * 0.06, { dur: 0.06, gain: 0.05, f0: 900, q: 2 }); } }
  stow() { if (this.ac) this._noise(this.ac.currentTime, { dur: 0.3, gain: 0.06, f0: 1600, f1: 300, q: 0.6 }); }
  updraft() { if (this.ac) { const t = this.ac.currentTime; this._noise(t, { dur: 1.1, gain: 0.12, f0: 200, f1: 2600, q: 0.5 }); this._tone(t, 220, { dur: 0.9, gain: 0.04, f1: 660, type: 'triangle', rev: true }); } }
  select() { if (this.ac) { const t = this.ac.currentTime; this._tone(t, 880, { dur: 0.08, gain: 0.05, type: 'triangle' }); this._tone(t + 0.06, 1320, { dur: 0.12, gain: 0.04, type: 'triangle' }); } }
  shutter() { if (this.ac) { const t = this.ac.currentTime; this._noise(t, { dur: 0.04, gain: 0.15, f0: 3000, q: 1 }); this._noise(t + 0.07, { dur: 0.05, gain: 0.12, f0: 2200, q: 1 }); } }
  thunder(gain = 0.6) {
    if (!this.ac) return;
    const ac = this.ac, t = ac.currentTime;
    // initial crack (close strikes) + long rolling rumble
    if (gain > 0.6) this._noise(t, { dur: 0.35, gain: 0.35 * gain, f0: 2400, f1: 300, q: 0.5 });
    for (let i = 0; i < 4; i++) {
      const st = t + 0.05 + i * (0.35 + Math.random() * 0.5), dur = 1.6 + Math.random() * 2.2;
      const src = ac.createBufferSource(); src.buffer = this.brown; src.playbackRate.value = 0.5 + Math.random() * 0.3;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(260 + Math.random() * 200, st); lp.frequency.exponentialRampToValueAtTime(70, st + dur);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, st); g.gain.linearRampToValueAtTime(gain * (0.9 - i * 0.15), st + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
      src.connect(lp).connect(g); g.connect(this.sfx); g.connect(this.revSend);
      src.start(st, Math.random()); src.stop(st + dur + 0.1);
    }
  }
  setWater(level) { if (this.ac) this.water.gain.setTargetAtTime(level, this.ac.currentTime, 0.4); }

  bell(gain = 0.5, when = 0) {
    if (!this.ac || gain < 0.005) return;
    const ac = this.ac, t = ac.currentTime + when, f0 = 196; // G3
    const partials = [[0.5, 0.6, 9], [1, 1, 6], [1.19, 0.45, 4], [1.5, 0.35, 3.5], [2, 0.5, 3], [2.5, 0.22, 2.2], [3, 0.2, 1.6], [4.2, 0.12, 1.1], [5.4, 0.06, 0.8]];
    const out = ac.createGain(); out.gain.value = gain; out.connect(this.sfx); out.connect(this.revSend);
    for (const [r, a, dec] of partials) {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f0 * r * (1 + (Math.random() - 0.5) * 0.002);
      const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g).connect(out); o.start(t); o.stop(t + dec + 0.1);
    }
  }

  // Footstep: a heel strike then a softer toe roll, textured by surface.
  // surface: 'concrete' | 'brick' | 'asphalt' | 'grass' | 'snow' | 'wet' | 'wood' | 'stone'; run = 0..1; foot 'L'|'R'
  step(gain = 0.1, surface = 'concrete', run = 0, foot = 'L') {
    if (!this.ac || this.ac.state !== 'running') return;
    const t = this.ac.currentTime + 0.005, r = Math.random, side = foot === 'R' ? 1.04 : 0.97;
    const g = gain * (0.85 + r() * 0.3), toe = 0.07 - run * 0.035;   // running: heel and toe almost together
    const thud = (at, k, f = 140) => this._noise(at, { dur: 0.07 + run * 0.03, gain: g * k, f0: f * side, type: 'lowpass', q: 0.9, buffer: this.brown });
    switch (surface) {
      case 'grass':
        thud(t, 0.9, 110);
        for (let i = 0; i < 5; i++) this._noise(t + i * 0.022 + r() * 0.012, { dur: 0.05 + r() * 0.04, gain: g * (0.32 - i * 0.04), f0: 3200 + r() * 2600, type: 'highpass', q: 0.4 });
        this._noise(t + toe, { dur: 0.09, gain: g * 0.18, f0: 4200, type: 'highpass', q: 0.4 });
        break;
      case 'snow':
        thud(t, 0.8, 120);
        for (let i = 0; i < 9; i++) this._noise(t + i * 0.017 + r() * 0.01, { dur: 0.02 + r() * 0.02, gain: g * (0.55 - i * 0.04), f0: 1400 + r() * 2600, q: 2.2 });
        break;
      case 'wet':
        thud(t, 0.7, 150);
        this._noise(t, { dur: 0.13, gain: g * 0.55, f0: 2600 * side, f1: 900, q: 0.9 });
        for (let i = 0; i < 3; i++) this._tone(t + 0.02 + r() * 0.08, 900 + r() * 900, { dur: 0.05, gain: g * 0.08, f1: 1900 + r() * 900, type: 'sine' });
        break;
      case 'wood':
        thud(t, 1.1, 200);
        this._tone(t, 150 * side, { dur: 0.09, gain: g * 0.35, f1: 120, type: 'triangle' });
        this._noise(t, { dur: 0.04, gain: g * 0.5, f0: 1300, q: 1.4 });
        this._noise(t + toe, { dur: 0.035, gain: g * 0.3, f0: 1100, q: 1.4 });
        break;
      default: { // hard surfaces
        const c = surface === 'asphalt' ? 1500 : surface === 'brick' ? 1900 : surface === 'stone' ? 2500 : 2200;
        const grit = surface === 'asphalt' ? 0.3 : surface === 'brick' ? 0.2 : 0.12;
        thud(t, 0.9);
        this._noise(t, { dur: 0.035, gain: g * 0.85, f0: c * side * (0.92 + r() * 0.16), q: 1.6 });          // heel click
        this._noise(t + 0.004, { dur: 0.08, gain: g * grit, f0: 5200, type: 'highpass', q: 0.5 });           // grit / scuff
        this._noise(t + toe, { dur: 0.03, gain: g * 0.42, f0: c * 1.25 * side, q: 1.8 });                     // toe
        if (run > 0.5) this._noise(t + toe + 0.02, { dur: 0.07, gain: g * 0.15, f0: 6000, type: 'highpass' }); // sole slide
      }
    }
  }
  // Car horn (two detuned square tones through a band-pass), gain by distance
  horn(gain = 0.08, long = false) {
    if (!this.ac || this.ac.state !== 'running' || gain < 0.004) return;
    const ac = this.ac, t = ac.currentTime, dur = long ? 0.55 : 0.22;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.9;
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.015);
    g.gain.setValueAtTime(gain, t + dur - 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    bp.connect(g).connect(this.sfx);
    for (const f of [392, 494]) { const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.01); o.connect(bp); o.start(t); o.stop(t + dur + 0.02); }
  }
  // Vehicle engine bed: rpm 0..1, throttle 0..1 (0,0 = silent)
  setEngine(rpm = 0, throttle = 0, on = false) {
    if (!this.ac) return;
    const ac = this.ac, t = ac.currentTime;
    if (!this._eng) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 40;
      const o2 = ac.createOscillator(); o2.type = 'square'; o2.frequency.value = 20;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300; lp.Q.value = 2;
      const g2 = ac.createGain(); g2.gain.value = 0.35;
      const g = ac.createGain(); g.gain.value = 0;
      o.connect(lp); o2.connect(g2).connect(lp); lp.connect(g).connect(this.sfx);
      o.start(); o2.start();
      this._eng = { o, o2, lp, g, rumble: this._bed(this.brown, 'lowpass', 180, 0, 0.8) };
    }
    const e = this._eng, f = 34 + rpm * 95;
    e.o.frequency.setTargetAtTime(f, t, 0.08);
    e.o2.frequency.setTargetAtTime(f * 0.5, t, 0.08);
    e.lp.frequency.setTargetAtTime(220 + rpm * 700 + throttle * 600, t, 0.08);
    e.g.gain.setTargetAtTime(on ? 0.05 + throttle * 0.06 + rpm * 0.03 : 0, t, on ? 0.08 : 0.3);
    e.rumble.gain.setTargetAtTime(on ? 0.12 + rpm * 0.25 : 0, t, 0.15);
  }
  jump() { if (this.ac) this._noise(this.ac.currentTime, { dur: 0.22, gain: 0.05, f0: 600, f1: 1800, q: 0.7 }); }
  land(strength = 1) {
    if (!this.ac) return;
    const t = this.ac.currentTime, s = Math.min(1, strength);
    this._noise(t, { dur: 0.14, gain: 0.08 + 0.12 * s, f0: 180, type: 'lowpass', buffer: this.brown });
    this._noise(t, { dur: 0.07, gain: 0.05 * s, f0: 1400, q: 1 });
  }
  chime() {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    [784, 988, 1175, 1568, 1976].forEach((f, i) => this._tone(t + i * 0.075, f, { dur: 0.9, gain: 0.07, type: 'triangle', rev: true }));
    this._tone(t + 0.4, 392, { dur: 1.4, gain: 0.05, type: 'sine', rev: true });
  }
  // locomotive bell: bright bronze clang, a few strokes
  trainBell() {
    if (!this.ac) return;
    const ac = this.ac;
    for (let k = 0; k < 3; k++) {
      const t = ac.currentTime + k * 0.42;
      const out = ac.createGain(); out.gain.value = 0.16; out.connect(this.sfx); out.connect(this.revSend);
      for (const [r, a, dec] of [[1, 1, 1.6], [2.0, 0.5, 1.0], [2.76, 0.35, 0.7], [5.4, 0.15, 0.35]]) {
        const o = ac.createOscillator(); o.frequency.value = 660 * r;
        const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
        o.connect(g).connect(out); o.start(t); o.stop(t + dec + 0.05);
      }
    }
  }
  trainDoor(open = true) {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    this._noise(t, { dur: 0.12, gain: 0.16, f0: 160, type: 'lowpass', buffer: this.brown });
    this._noise(t + 0.01, { dur: 0.05, gain: 0.08, f0: 1700, q: 2 });
    if (open) this._noise(t + 0.25, { dur: 0.5, gain: 0.07, f0: 120, f1: 300, type: 'lowpass', buffer: this.brown }); // engine catches
  }
  whistle() {
    if (!this.ac) return;
    const ac = this.ac, t = ac.currentTime;
    for (const f of [440, 554, 659]) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
      const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 0.08); g.gain.setValueAtTime(0.06, t + 1.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      o.connect(lp).connect(g).connect(this.sfx); g.connect(this.revSend); o.start(t); o.stop(t + 1.7);
    }
  }
  _bird(t) {
    // a short trill of 2–5 chirps with downward/upward sweeps
    const base = 2600 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 4), up = Math.random() < 0.5;
    for (let i = 0; i < n; i++) this._tone(t + i * (0.09 + Math.random() * 0.04), base * (1 + i * 0.03), { dur: 0.07, gain: 0.018, f1: base * (up ? 1.35 : 0.7) });
  }
  _trainHorn(t, gain) {
    // distant freight horn: two long chords through heavy low-pass + reverb
    const ac = this.ac;
    for (const [start, dur] of [[0, 1.6], [2.0, 0.7], [3.0, 2.2]]) {
      for (const f of [311, 370, 466]) {
        const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * 0.5;
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
        const g = ac.createGain(); const s = t + start;
        g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(gain, s + 0.15); g.gain.setValueAtTime(gain, s + dur - 0.2); g.gain.linearRampToValueAtTime(0, s + dur);
        o.connect(lp).connect(g); g.connect(this.revSend); g.connect(this.sfx); o.start(s); o.stop(s + dur + 0.05);
      }
    }
  }

  // called every frame from the game loop
  update(dt, env) {
    if (!this.ac || this.ac.state !== 'running') return;
    this.night = env.night;
    const outdoorsDay = env.night < 0.4 && env.weather !== 'rain' && env.weather !== 'snow';
    this._birdT -= dt;
    if (this._birdT <= 0) {
      this._birdT = 2 + Math.random() * 6;
      if (outdoorsDay) this._bird(this.ac.currentTime + Math.random() * 0.3);
    }
    this._trainT -= dt;
    if (this._trainT <= 0) { this._trainT = 150 + Math.random() * 240; this._trainHorn(this.ac.currentTime, 0.012); }
  }
}
