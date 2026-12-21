// Performance bench for the browser console / preview: `await (await import('/dev/bench.js')).bench()`.
// Freezes the live loop, pins the internal resolution, keeps the GPU warm and reports the median per frame:
// cpu ms, GPU ms per pass (timer queries), draw calls and triangles.
export async function bench({ spots = ['bellTower', 'gateway', 'memorialUnion', 'greek', 'rossAde', 'mackey', '@sky'], n = 90, pr = 1.25, hook, detail = false } = {}) {
  const c = window.__purdue, R = c.renderer, gl = R.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const raf = window.__raf0 || window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = () => 0;                 // stop the live loop
  await new Promise((r) => setTimeout(r, 100));
  if (pr && Math.abs(R.getPixelRatio() - pr) > 0.01) { R.setPixelRatio(pr); c.post.composer.setPixelRatio(pr); dispatchEvent(new Event('resize')); }
  const med = (a) => { a = [...a].sort((x, y) => x - y); return a.length ? +a[a.length >> 1].toFixed(2) : null; };
  const p95 = (a) => { a = [...a].sort((x, y) => x - y); return a.length ? +a[Math.floor(a.length * 0.95)].toFixed(2) : null; };
  const out = {};
  const SM = R.shadowMap;
  for (const s of spots) {
    if (typeof s === 'string') { dispatchEvent(new CustomEvent('ui:travel', { detail: { id: s } })); c.debugCam = null; } else c.debugCam = s.cam;
    for (let i = 0; i < 90; i++) c.debugTick(1 / 60);
    await new Promise((r) => setTimeout(r, 150));
    hook?.(c);
    for (let i = 0; i < 90; i++) c.debugTick(1 / 60);     // warm clocks
    const qs = [], cpu = [], calls = [], tris = [];
    const smR = SM.render, rr = R.render;
    let cur = null, stage = 0;
    const begin = (l, f) => { if (cur) gl.endQuery(ext.TIME_ELAPSED_EXT); cur = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, cur); qs.push([l, f, cur]); };
    const end = () => { if (cur) { gl.endQuery(ext.TIME_ELAPSED_EXT); cur = null; } };
    let f = 0; const shC = [], shT = [];
    SM.render = function (l, sc, cam) {
      if (!l.length) return smR.call(SM, l, sc, cam);
      const a = R.info.render.calls, b = R.info.render.triangles;
      begin('shadow', f); smR.call(SM, l, sc, cam); begin('main', f);
      if (f >= 0) { shC[f] = (shC[f] || 0) + R.info.render.calls - a; shT[f] = (shT[f] || 0) + R.info.render.triangles - b; }
    };
    R.render = function (sc, cam) { if (sc !== c.scene && stage === 1) { begin('post', f); stage = 2; } if (sc === c.scene) stage = 1; rr.call(R, sc, cam); };
    R.info.autoReset = false;
    for (f = 0; f < n; f++) {
      stage = 0; R.info.reset();
      const t = performance.now(); c.debugTick(1 / 60); cpu.push(performance.now() - t); end();
      calls.push(R.info.render.calls); tris.push(R.info.render.triangles);
    }
    SM.render = smR; R.render = rr; R.info.autoReset = true;
    await new Promise((r) => setTimeout(r, 400));
    const G = {};
    for (const [l, fr, q] of qs) { if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) (G[l] ||= []).push([fr, gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6]); gl.deleteQuery(q); }
    const g = {}; for (const k in G) { const per = []; for (const [fr, v] of G[k]) per[fr] = (per[fr] || 0) + v; g[k] = per.filter((v) => v !== undefined); }
    const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
    out[typeof s === 'string' ? s : s.name] = { cpu: med(cpu), cpu95: p95(cpu), shadow: +avg(g.shadow || []).toFixed(2), main: med(g.main || []), post: med(g.post || []), calls: Math.round(avg(calls)), Mtri: +(avg(tris) / 1e6).toFixed(2), shCalls: Math.round(avg(shC)), shMtri: +(avg(shT) / 1e6).toFixed(2) };
  }
  window.requestAnimationFrame = raf;
  return out;
}
