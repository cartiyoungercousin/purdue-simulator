// Worker half of synth.js: calls a sound module's `synth` with a stand-in audio context and posts the raw samples back.
self.onmessage = async ({ data }) => {
  try {
    const all = [];
    const ac = { sampleRate: data.sampleRate, createBuffer: (ch, n, sr) => {
      const chs = Array.from({ length: ch }, () => new Float32Array(n)); all.push(...chs);
      return { chs, sr, length: n, sampleRate: sr, numberOfChannels: ch, duration: n / sr, getChannelData: (c) => chs[c] };
    } };
    const out = (await import(data.url)).synth(ac);
    const strip = (v) => (v.chs ? { chs: v.chs, sr: v.sr } : Array.isArray(v) ? v.map(strip) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, strip(x)])));
    self.postMessage({ out: strip(out) }, all.map((d) => d.buffer));
  } catch (e) { self.postMessage({ error: String(e?.message || e) }); }
};
