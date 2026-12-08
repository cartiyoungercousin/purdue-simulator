// Loads every landmark module independently so one failure never breaks the world.
const KEYS = [
  'bellTower', 'engineeringFountain', 'blockP', 'loebFountain', 'johnPurdue', 'boilermakerSpecial',
  'memorialUnion', 'hovde', 'elliott', 'armstrong', 'mackey', 'rossAde', 'gateway', 'bookstore', 'greek',
  'gameday', 'airport',
];

export async function buildLandmarks(ctx) {
  const updaters = [];
  // fetch every module at once (one network round trip instead of one per landmark), then build in order
  const mods = KEYS.map((key) => import(`./${key}.js`).catch((e) => ({ __err: e })));
  let i = 0;
  for (const key of KEYS) {
    const idx = i;
    ctx.progress(i++ / KEYS.length, `Landmarks: ${key}`);
    try {
      const mod = await mods[idx];
      if (mod.__err) throw mod.__err;
      // module picks its own anchor(s) out of ctx.data.landmarks; we pass the primary one if it exists
      const res = mod.build(ctx, ctx.data.landmarks[key] || null);
      if (res?.group && !res.group.parent) ctx.scene.add(res.group);
      if (res?.update) updaters.push([key, res.update]);
    } catch (err) {
      console.warn(`[landmarks] ${key} failed:`, err);
    }
  }
  ctx.progress(1, 'Landmarks done');
  return {
    update(dt, env) {
      const P = ctx.profileLandmarks; // debug: per-landmark ms totals
      if (!P) { for (const [, u] of updaters) u(dt, env); return; }
      for (const [k, u] of updaters) { const t = performance.now(); u(dt, env); P[k] = (P[k] || 0) + performance.now() - t; }
    },
  };
}
