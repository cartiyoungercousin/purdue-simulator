// Finds stutters: moves the camera along a route at a fixed step and logs every frame that takes much longer than the median,
// with the per-section times and what three.js created on it. `await (await import('/dev/hitch.js')).hitch()`
export const ROUTES = {
  walk: { from: [0, 60], to: [-60, 420], h: 1.9, speed: 6 }, drive: { from: [-20, 430], to: [-700, 420], h: 3, speed: 22 },
  north: { from: [-60, -80], to: [-380, -760], h: 4, speed: 30 }, fly: { from: [300, 700], to: [-500, -900], h: 90, speed: 70 },
};
export async function hitch({ routes = Object.keys(ROUTES), secs = 12, spin = 0.25 } = {}) {
  const c = window.__purdue, R = c.renderer, gl = R.getContext(), px = new Uint8Array(4), out = {};
  window.requestAnimationFrame = () => 0; await new Promise((r) => setTimeout(r, 60));
  for (const name of routes) {
    const r = ROUTES[name], L = Math.hypot(r.to[0] - r.from[0], r.to[1] - r.from[1]), ux = (r.to[0] - r.from[0]) / L, uz = (r.to[1] - r.from[1]) / L;
    let s = 0, t = 0;
    c.debugCam = (cam) => { const d = Math.min(s, L), a = Math.atan2(ux, uz) + Math.sin(t * spin * 6) * 0.9; cam.position.set(r.from[0] + ux * d, r.h, r.from[1] + uz * d); cam.lookAt(cam.position.x + Math.sin(a), r.h - (r.h > 20 ? 0.35 : 0.02), cam.position.z + Math.cos(a)); cam.updateMatrixWorld(); };
    for (let i = 0; i < 40; i++) c.debugTick(1 / 60);
    const N = Math.min(secs * 60, Math.ceil(L / r.speed * 60)), ms = [], ev = [];
    for (let i = 0; i < N; i++) {
      s += r.speed / 60; t += 1 / 60; c.profile = {};
      const p0 = R.info.programs.length, g0 = R.info.memory.geometries, x0 = R.info.memory.textures, t0 = performance.now();
      c.debugTick(1 / 60); const cpu = performance.now() - t0; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const tot = performance.now() - t0;
      ms.push(tot); ev.push([i, +tot.toFixed(1), +cpu.toFixed(1), Object.entries(c.profile).filter(([, v]) => v > 1).map(([k, v]) => k + ':' + v.toFixed(1)).join(' '), R.info.programs.length - p0, R.info.memory.geometries - g0, R.info.memory.textures - x0, c.probe?.face]);
      if (i % 60 === 59) await new Promise((q) => setTimeout(q, 1));
    }
    const so = [...ms].sort((a, b) => a - b), med = so[N >> 1];
    out[name] = { n: N, med: +med.toFixed(1), p95: +so[Math.floor(N * 0.95)].toFixed(1), p99: +so[Math.floor(N * 0.99)].toFixed(1), max: +so[N - 1].toFixed(1), over: ms.filter((v) => v > med * 1.8).length, worst: ev.sort((a, b) => b[1] - a[1]).slice(0, 7).map((e) => e.join('|')) };
  }
  c.profile = null; c.debugCam = null; return out;
}
