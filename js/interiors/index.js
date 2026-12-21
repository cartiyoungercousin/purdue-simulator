// Walk-in interiors for major buildings. Each interior lives inside its real building footprint (built lazily on
// first entry), is entered/left with [E] at real entrance doors, and while inside the player walks in the
// interior's own CollisionWorld under fixed indoor lighting (exposure locked, rain/snow hidden, gadgets stowed).
//
// Interior module contract (js/interiors/<key>.js):
//   export function meta(ctx) -> null | {
//     name, origin: [x, z] (world), rot (radians, local->world like Object3D.rotation.y),
//     doors: [{ out: [lx, lz], outYaw, in: [lx, lz], inYaw, label? }]   // LOCAL coords; yaw: 0 faces local +z... see Kit
//     light?: { color, ground, hemi, dir, dirColor, env, exposure }
//   }
//   export async function build(ctx, K, meta)   // K = Kit (./kit.js) already placed at origin/rot; fill it
import * as THREE from 'three';
import { Kit } from './kit.js';

export const INTERIOR_KEYS = ['memorialUnion', 'elliott', 'mackey', 'armstrong', 'walc', 'bookstore'];

export async function initInteriors(ctx, sys) {
  const { player, collision, weather, sky, ui } = sys;
  const L = {
    hemi: ctx.reservedLights?.inHemi || new THREE.HemisphereLight(0xfff4e6, 0xcbbba2, 0),
    dir: ctx.reservedLights?.inDir || new THREE.DirectionalLight(0xfff1dc, 0),
  };
  L.dir.position.set(0.3, 1, 0.45); L.dir.target.position.set(0, 0, 0);
  ctx.scene.add(L.hemi, L.dir, L.dir.target);

  const list = [];
  // glowing gold rings on the pavement at every enterable door (pulse gently; hidden while indoors)
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xe8c66a, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false });
  const ringGroup = new THREE.Group(); ringGroup.name = 'interior-door-markers';
  const ringGeo = new THREE.RingGeometry(0.85, 1.0, 40).rotateX(-Math.PI / 2);
  const dotGeo = new THREE.CircleGeometry(0.16, 16).rotateX(-Math.PI / 2);
  ctx.scene.add(ringGroup);
  const RING_CAP = 96, _rm = new THREE.Matrix4();
  const ringSets = [ringGeo, dotGeo].map((g) => { const im = new THREE.InstancedMesh(g, ringMat, RING_CAP); im.count = 0; im.renderOrder = 2; im.frustumCulled = false; ringGroup.add(im); return im; });

  // Interior modules (~600 KB) are fetched in parallel in the background after the world is ready (loadAll), not
  // during boot; entering an interior waits for them if needed.
  let loading = null;
  function loadAll() {
    if (loading) return loading;
    loading = (async () => {
      const mods = await Promise.all(INTERIOR_KEYS.map((key) => import(`./${key}.js`).then((mod) => ({ key, mod }), (e) => { console.warn(`[interiors] ${key} unavailable:`, e); return null; })));
      for (const r of mods) {
        if (!r) continue;
        const { key, mod } = r;
        try {
          const m = mod.meta(ctx);
          if (!m) continue;
          const it = { key, mod, m, K: null, building: null };
          list.push(it);
          m.doors.forEach((d, i) => {
            const tmp = new Kit(ctx, { key, origin: m.origin, rot: m.rot });
            const [x, z] = tmp.toWorld(d.out[0], d.out[1]);
            ctx.interact.add({ x, z, r: d.r || 3.2, zone: null, prompt: `[E] Enter ${m.name}${d.label ? ' · ' + d.label : ''}`, action: () => api.enter(key, i) });
            for (const im of ringSets) if (im.count < RING_CAP) { im.setMatrixAt(im.count++, _rm.makeTranslation(x, 0.06, z)); im.instanceMatrix.needsUpdate = true; }
          });
        } catch (e) { console.warn(`[interiors] ${key} unavailable:`, e); }
      }
      sys.onList?.(api.list);
    })();
    return loading;
  }

  const fadeEl = document.getElementById('fade');
  const fade = (v) => new Promise((res) => {
    if (!fadeEl) return res();
    fadeEl.style.transition = 'opacity 0.22s'; fadeEl.style.opacity = String(v);
    setTimeout(res, 240);
  });

  async function ensure(it) {
    if (it.K) return it.K;
    if (!it.building) it.building = (async () => {
      const t0 = performance.now();
      const K = new Kit(ctx, { key: it.key, origin: it.m.origin, rot: it.m.rot });
      await it.mod.build(ctx, K, it.m);
      K.finish();
      K.group.visible = false;
      ctx.scene.add(K.group);
      it.m.doors.forEach((d, i) => {
        const [x, z] = K.toWorld(d.in[0], d.in[1]);
        ctx.interact.add({ x, z, r: d.rIn || 2.4, zone: it.key, prompt: `[E] Exit ${it.m.name}${d.label ? ' · ' + d.label : ''}`, action: () => api.exit(i) });
      });
      for (const ex of K.exits || []) { // extra exit triggers a module may add (K.exits.push({x,z,door}))
        const [x, z] = K.toWorld(ex.x, ex.z);
        ctx.interact.add({ x, z, r: ex.r || 2.4, zone: it.key, prompt: `[E] Exit ${it.m.name}`, action: () => api.exit(ex.door || 0) });
      }
      // background-compile for Post's HDR target (the variant actually drawn), so entering doesn't stall a frame
      try { if (ctx.warmBuffers) await ctx.warmBuffers(K.group); } catch { /* */ }
      try { if (ctx.warmShaders) await ctx.warmShaders(K.group); else ctx.renderer.compile(K.group, ctx.camera); } catch { /* */ }
      console.info(`[interiors] ${it.key} built in ${Math.round(performance.now() - t0)} ms (${K.people.length} people)`);
      it.K = K;
      return K;
    })();
    return it.building;
  }

  let cur = null, busy = false;
  const api = {
    get list() { return list.map((it) => ({ key: it.key, name: it.m.name })); },
    loadAll,
    get current() { return cur ? cur.key : null; },
    get kit() { return cur ? cur.K : null; },
    async enter(key, door = 0) {
      if (busy) return;
      busy = true;
      await loadAll();
      const it = list.find((x) => x.key === key); if (!it) { busy = false; return; }
      try {
        await fade(1);
        if (cur && cur !== it) api.leaveSilently();
        const K = await ensure(it);
        cur = it; K.group.visible = true;
        player.col = K.col;
        if (player.gadget !== 'walk') player.setGadget('walk');
        const d = it.m.doors[door] || it.m.doors[0];
        const [x, z] = K.toWorld(d.in[0], d.in[1]);
        player.spawn(x, z, K.yawToWorld(d.inYaw ?? 0));
        ui.toast?.(`${it.m.name}`, 2.2);
      } catch (e) { console.error('[interiors] enter failed', e); api.leaveSilently(); }
      await fade(0);
      busy = false;
    },
    async exit(door = 0) {
      if (busy || !cur) return; busy = true;
      const it = cur;
      await fade(1);
      api.leaveSilently();
      const d = it.m.doors[door] || it.m.doors[0];
      const tmp = it.K;
      const [x, z] = tmp.toWorld(d.out[0], d.out[1]);
      player.spawn(x, z, tmp.yawToWorld(d.outYaw ?? Math.PI));
      await fade(0);
      busy = false;
    },
    // drop out of the interior without moving the player (fast travel, respawn)
    leaveSilently() {
      if (!cur) return;
      if (cur.K) cur.K.group.visible = false;
      cur = null;
      player.col = collision;
    },
    update(dt, env) {
      const on = !!cur;
      ringGroup.visible = !on;
      ringMat.opacity = 0.32 + 0.22 * Math.sin((env.elapsed || 0) * 2.4);
      if (on) {
        const lt = cur.m.light || {};
        L.hemi.color.set(lt.color ?? 0xfff4e6); L.hemi.groundColor.set(lt.ground ?? 0xcbbba2); L.hemi.intensity = lt.hemi ?? 1.5;
        L.dir.color.set(lt.dirColor ?? 0xfff1dc); L.dir.intensity = lt.dir ?? 1.1;
        if (sky) {
          sky.sun.intensity *= lt.sun ?? 0.25;
          sky.hemi.intensity *= 0.3;
          sky.exposure = lt.exposure ?? 1.0;
          sky.dayLook = 0; sky.nightLook = 0;
        }
        ctx.scene.environmentIntensity = lt.env ?? 0.35;
        if (weather) { if (weather.rain) weather.rain.visible = false; if (weather.snow) weather.snow.visible = false; }
        cur.K.update(dt, env);
      } else if (L.hemi.intensity !== 0) {
        L.hemi.intensity = 0; L.dir.intensity = 0; ctx.scene.environmentIntensity = 1;
      }
    },
  };
  window.__interiors = api;
  ctx.interiors = api;
  return api;
}
