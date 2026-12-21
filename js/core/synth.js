// Runs a sound module's `synth(ac)` on a worker thread. Generating the stadium's drums, noise beds and reverb takes
// ~180 ms, which used to freeze the game for a moment on the walk up to Ross-Ade.
// The module must have no imports (import maps don't reach workers) and `synth` may only use ac.sampleRate / ac.createBuffer.
const isFake = (v) => v && v.chs && v.sr;
const real = (ac, v) => {
  if (isFake(v)) { const b = ac.createBuffer(v.chs.length, v.chs[0].length, v.sr); v.chs.forEach((d, c) => b.copyToChannel(d, c)); return b; }
  if (Array.isArray(v)) return v.map((x) => real(ac, x));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, real(ac, x)]));
};

/** @returns {Promise<object>} what `synth` returned, with real AudioBuffers */
export function synthOffThread(ac, moduleUrl) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./synth_worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { w.terminate(); if (e.data.error) reject(new Error(e.data.error)); else resolve(real(ac, e.data.out)); };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || 'worker failed')); };
    w.postMessage({ url: moduleUrl, sampleRate: ac.sampleRate });
  }).catch(async (e) => { // no module workers here: do it on the main thread like before
    console.warn('[synth] worker unavailable, using the main thread', e);
    return (await import(moduleUrl)).synth(ac);
  });
}
