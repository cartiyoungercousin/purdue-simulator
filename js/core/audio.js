// Tiny synthesized soundscape: bell strikes, footsteps, wind & rain beds, pickup chime, train whistle.
export class Audio {
  constructor(settings) {
    this.settings = settings;
    this.ac = null;
  }
  unlock() {
    if (this.ac) { this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ac = (this.ac = new AC());
    this.master = ac.createGain();
    this.master.gain.value = this.settings.get('volume') ?? 0.6;
    this.master.connect(ac.destination);
    this.settings.onChange((k, v) => { if (k === 'volume') this.master.gain.value = v; });
    // noise buffer
    const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    this.brown = buf;
    const wb = ac.createBuffer(1, len, ac.sampleRate), wd = wb.getChannelData(0);
    for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1;
    this.white = wb;
    this.wind = this._bed(this.brown, 400, 0.0);
    this.rain = this._bed(this.white, 2500, 0.0);
  }
  _bed(buffer, freq, gain) {
    const ac = this.ac, src = ac.createBufferSource(); src.buffer = buffer; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = ac.createGain(); g.gain.value = gain;
    src.connect(f).connect(g).connect(this.master); src.start();
    return g;
  }
  setBeds(wind, rain) {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    this.wind.gain.setTargetAtTime(wind, t, 1.5);
    this.rain.gain.setTargetAtTime(rain, t, 1.5);
  }
  bell(gain = 0.5, when = 0) {
    if (!this.ac || gain < 0.005) return;
    const ac = this.ac, t = ac.currentTime + when, f0 = 196; // G3
    const partials = [[0.5, 0.6, 9], [1, 1, 6], [1.19, 0.45, 4], [1.5, 0.35, 3.5], [2, 0.5, 3], [2.5, 0.22, 2.2], [3, 0.2, 1.6], [4.2, 0.12, 1.1], [5.4, 0.06, 0.8]];
    const out = ac.createGain(); out.gain.value = gain; out.connect(this.master);
    for (const [r, a, dec] of partials) {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f0 * r * (1 + (Math.random() - 0.5) * 0.002);
      const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g).connect(out); o.start(t); o.stop(t + dec + 0.1);
    }
  }
  step(gain = 0.08, snow = 0) {
    if (!this.ac) return;
    const ac = this.ac, t = ac.currentTime;
    const src = ac.createBufferSource(); src.buffer = this.white; src.playbackRate.value = 0.7 + Math.random() * 0.3;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = snow > 0.3 ? 900 : 1700 + Math.random() * 400; f.Q.value = 0.9;
    const g = ac.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + (snow > 0.3 ? 0.16 : 0.07));
    src.connect(f).connect(g).connect(this.master); src.start(t, Math.random()); src.stop(t + 0.2);
  }
  chime() {
    if (!this.ac) return;
    const ac = this.ac, t = ac.currentTime;
    [784, 988, 1175, 1568].forEach((f, i) => {
      const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = ac.createGain(); g.gain.setValueAtTime(0, t + i * 0.08); g.gain.linearRampToValueAtTime(0.18, t + i * 0.08 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.08 + 0.7);
      o.connect(g).connect(this.master); o.start(t + i * 0.08); o.stop(t + i * 0.08 + 0.8);
    });
  }
  whistle() {
    if (!this.ac) return;
    const ac = this.ac, t = ac.currentTime;
    for (const f of [440, 554, 659]) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
      const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 0.08); g.gain.setValueAtTime(0.06, t + 1.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      o.connect(lp).connect(g).connect(this.master); o.start(t); o.stop(t + 1.7);
    }
  }
}
