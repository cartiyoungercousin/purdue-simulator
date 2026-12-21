// Purdue Simulator — bootstrap, loading, game loop.
import * as THREE from 'three';
import { settings, QUALITY } from './core/settings.js';
import { CollisionWorld } from './core/collision.js';
import { SkySystem } from './core/sky.js';
import { Player } from './core/player.js';
import { Post } from './core/post.js';
import { warmBuffers } from './core/warm.js';
import { WeatherFX } from './core/weather.js';
import { Collectibles } from './core/collectibles.js';
import { createFirstNight } from './ui/firstNight.js';
import { Audio } from './core/audio.js';
import { Cinematic } from './core/cinematic.js';
import { createSurfaceMap } from './core/surface.js';
import { localHour, formatClock, LiveWeather, goldenHour } from './core/env.js';
import { SPAWN } from './world/infill.js';
import { cullInstances } from './world/instances.js';

const PALETTE = {
  gold: 0xcfb991, goldDark: 0x8e6f3e, rush: 0xdaaa00, black: 0x000000, steel: 0x555960,
  brick: 0x8c3f2b, brickDark: 0x6e2f22, brickLight: 0xa65a3f, limestone: 0xd9cfb8, limestoneDark: 0xbfb39a,
  slate: 0x4a4f57, copper: 0x6f9c8a, asphalt: 0x2f3134, concrete: 0xbab5ab, grass: 0x5d7f3a, water: 0x2d5a78,
};

function fatal(msg) {
  const el = document.getElementById('fatal');
  el.style.display = 'flex';
  el.innerHTML = `<div><div style="font:400 34px/1.2 var(--varsity);color:#e0c896;margin-bottom:12px">Well, shoot.</div>${msg}</div>`;
}

// start downloading the campus data right away, in parallel with the UI / three.js modules
const campusFetch = fetch('data/campus.json');
campusFetch.catch(() => {});

// ---------- UI (menu is visible immediately) ----------
let ui;
try {
  const mod = await import('./ui/ui.js');
  ui = mod.createUI({ settings, data: null });
} catch (e) {
  console.error(e);
  ui = new Proxy({}, { get: (t, k) => (k === 'isMenuOpen' ? () => false : k === 'handleEscape' ? () => false : () => {}) });
}

// ---------- renderer ----------
const container = document.getElementById('game');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
} catch (e) {
  fatal('WebGL is not available in this browser. Try Chrome, Edge, Firefox or Safari with hardware acceleration enabled.');
  throw e;
}
let quality = settings.quality;
renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio));
renderer.setSize(innerWidth, innerHeight);
// [rendering] AgX tone mapping; post.js applies exposure + AgX itself (sky.js sets the exposure every frame)
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
// skip the blocking shader-log queries in production (keeps detailed shader errors on localhost)
if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) renderer.debug.checkShaderErrors = false;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);
renderer.domElement.tabIndex = 0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(settings.get('fov') || 70, innerWidth / innerHeight, 0.3, 11000);
camera.position.set(0, 2, 40);

const collision = new CollisionWorld();
const updaters = [];
const env = {
  elapsed: 0, hour: 12, night: 0, sunDir: new THREE.Vector3(0, 1, 0), weather: 'clear', wet: 0, snow: 0,
  player: new THREE.Vector3(0, 0, 40), camera,
};
let progressBase = 0, progressSpan = 0;
const ctx = {
  THREE, scene, renderer, camera, data: null, settings, quality, palette: PALETTE, env,
  uniforms: { uTime: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uCloudCover: { value: 0.3 }, uWind: { value: new THREE.Vector2(3, 1.2) }, uFlash: { value: 0 } },
  collide: {
    addPolygon: (p, a, b) => collision.addPolygon(p, a, b),
    addCircle: (x, z, r, a, b) => collision.addCircle(x, z, r, a, b),
    addBox: (x, z, w, d, ry, a, b) => collision.addBox(x, z, w, d, ry, a, b),
  },
  labels: { list: [], add(l) { if (l && l.name && Number.isFinite(l.x)) this.list.push({ r: 30, ...l }); } },
  interact: { list: [], add(it) { this.list.push(it); } }, // { x, z, r, prompt, action() }
  onUpdate: (fn) => updaters.push(fn),
  progress: (f, text) => ui.setProgress(progressBase + progressSpan * Math.min(1, Math.max(0, f)), text),
};
window.__purdue = ctx; // handy for debugging in the console

function stage(base, span) { progressBase = base; progressSpan = span; }
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---------- loading ----------
async function loadData() {
  stage(0, 0.15);
  ctx.progress(0, 'Surveying campus');
  const res = await campusFetch.catch(() => fetch('data/campus.json'));
  if (!res.ok) throw new Error(`campus.json: HTTP ${res.status}`);
  const total = +res.headers.get('content-length') || 0;
  if (!res.body || !total) return res.json();
  const reader = res.body.getReader();
  const chunks = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length;
    ctx.progress(got / total, 'Surveying campus');
  }
  const buf = new Uint8Array(got); let o = 0;
  for (const c of chunks) { buf.set(c, o); o += c.length; }
  return JSON.parse(new TextDecoder().decode(buf));
}

let sky, player, post, weather, collectibles, audio, liveWeather, worldRes, landmarksRes, surface, traffic = null, interiors = null;
let ready = false, playing = false, cinematic = null, photo = false, captureNext = false;
let arrive = null; // first Play: the camera glides down from the title shot to behind the player

async function boot() {
  ctx.data = await loadData();
  performance.mark('boot:data');
  ui.setData?.(ctx.data);

  audio = ctx.audio = new Audio(settings);
  sky = new SkySystem(ctx);
  // Every light that will ever exist is created now (intensity 0 until used) so the shader program keys are final
  // early and shaders can be compiled while the landmarks are still being built (see earlyCompile below).
  {
    const inHemi = new THREE.HemisphereLight(0xfff4e6, 0xcbbba2, 0), inDir = new THREE.DirectionalLight(0xfff1dc, 0);
    const hi = ctx.quality?.detail === 'high';
    const jet = hi ? new THREE.PointLight(0xff9a48, 0, 6, 2) : null;       // jetpack flame glow (gadgets.js)
    const spot = hi ? new THREE.SpotLight(0xfff0d0, 0, 55, 0.48, 0.55, 1.4) : null; // train headlight (vehicle.js re-parents it)
    scene.add(inHemi, inDir, inDir.target); if (jet) scene.add(jet); if (spot) scene.add(spot, spot.target);
    ctx.reservedLights = { inHemi, inDir, jet, spot };
  }
  weather = new WeatherFX(ctx);
  if (settings.get('weather') !== 'live') { weather.setTarget(settings.get('weather')); weather.settle(); }
  liveWeather = new LiveWeather();
  liveWeather.onUpdate = () => applyWeatherSetting();
  applyWeatherSetting();

  stage(0.15, 0.55);
  try {
    const { buildWorld } = await import('./world/world.js');
    worldRes = await buildWorld(ctx);
  } catch (e) { console.error('[world] build failed', e); }
  performance.mark('boot:world');

  stage(0.7, 0.25);
  let createModel = null;
  try {
    const { buildLandmarks } = await import('./landmarks/index.js');
    landmarksRes = await buildLandmarks(ctx);
    createModel = (await import('./landmarks/boilermakerSpecial.js')).createBoilermakerSpecial;
  } catch (e) { console.error('[landmarks] failed', e); }
  performance.mark('boot:landmarks');
  // start compiling the world's + landmarks' shaders now; the GPU process works on them while the rest of boot runs
  let earlyCompile = Promise.resolve();
  try {
    updateEnv(0); sky.update(0.016, env, simDate(), weather.state);
    const warmRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); // any target = Post's linear, untonemapped variants
    renderer.setRenderTarget(warmRT);
    if (renderer.compileAsync) earlyCompile = renderer.compileAsync(scene, camera).catch(() => {}).finally(() => warmRT.dispose());
    renderer.setRenderTarget(null);
  } catch (e) { renderer.setRenderTarget(null); console.warn('[boot] early compile skipped', e); }

  stage(0.95, 0.05);
  ctx.progress(0, 'Hiding twelve golden trains');
  await tick();
  collectibles = new Collectibles(ctx, collision, createModel);
  ui.setCollectibles(collectibles.count, collectibles.total);
  ui.markCollectibles(collectibles.markers());

  surface = ctx.surface = createSurfaceMap(ctx.data);
  player = new Player(ctx, collision, renderer.domElement);
  // footsteps: the character calls onStep at each visible foot plant (falls back to gait phase if it doesn't)
  if (player.character) player.character.onStep = (foot, k = 1) => { stepByCallback = performance.now(); playStep(foot, k); };
  const bt = ctx.data.landmarks.bellTower || { x: 0, z: 0 };
  player.spawn(bt.x + SPAWN.dx, bt.z + SPAWN.dz, SPAWN.yaw, SPAWN.pitch);
  env.player = new THREE.Vector3().copy(player.pos); // LOD/shadow focus (player in game, shot target in menu)
  player.onGadgetChange = (id) => { audio.select(); ui.setGadget?.({ active: id, fuel: player.fuel, flying: !player.grounded, gliding: player.gliding, grounded: player.grounded }); };

  // gadgets (jetpack / glider / skateboard models) — optional module
  try {
    const { createGadgets } = await import('./core/gadgets.js');
    player.attachGadgets(createGadgets(ctx));
  } catch (e) { console.warn('[gadgets] unavailable', e); }
  ui.setGadget?.({ active: 'walk', fuel: 1, flying: false });
  // drivable Boilermaker Special — optional module
  try { const { createVehicle } = await import('./core/vehicle.js'); createVehicle(ctx, player); } catch (e) { console.warn('[vehicle] unavailable', e); }
  // flyable plane (gadget 5 / KLAF fly-out) — optional module
  ctx.ui = ui;
  try { const { createPlane } = await import('./core/plane.js'); createPlane(ctx, player); } catch (e) { console.warn('[plane] unavailable', e); }
  cinematic = new Cinematic(ctx, document.getElementById('fade'));
  weather.onLightning = (delay, strength) => setTimeout(() => audio.thunder(strength * 0.7), delay * 1000);

  // fast-travel destinations (ids are landmark keys, plus 'spawn')
  const L = ctx.data.landmarks;
  const DEST = [
    ['spawn', 'Bell Tower (spawn)', 'Memorial Mall'], ['engineeringFountain', 'Engineering Fountain', 'Purdue Mall'],
    ['hovde', 'Hovde Hall', 'Administration'], ['elliott', 'Elliott Hall of Music', 'Concert hall'],
    ['gateway', 'Gateway to the Future', 'State St & Grant St'], ['memorialUnion', 'Purdue Memorial Union', 'Student union'],
    ['bookstore', 'University Book Store', 'State St & Grant St'], ['boilermaker', 'Boilermaker Special', 'Stewart Center'],
    ['blockP', 'Unfinished Block P', 'Sculpture'], ['loebFountain', 'Loeb Fountain', 'Memorial Mall'],
    ['johnPurdueStatue', 'John Purdue Statue', 'Memorial Mall'], ['armstrong', 'Neil Armstrong Hall', 'Engineering'],
    ['mackey', 'Mackey Arena', 'Basketball'], ['rossAde', 'Ross–Ade Stadium', 'Football'],
    ['greek', 'Greek Houses', 'Waldron St · fraternities & sororities'],
    ['airport', 'Purdue University Airport (KLAF)', 'Fly out with Purdue Aviation'],
    ['@sky', 'Sky View', '250 m above campus — bring a glider'],
  ].filter(([id]) => id === 'spawn' || id === 'boilermaker' || id === '@sky' || L[id]);
  ui.setDestinations?.(DEST.map(([id, name, sub]) => ({ id, name, sub })));

  post = new Post(ctx);
  // Compile the shaders of something built after boot (lazy scenes, interiors) in the background, for Post's HDR
  // target, so it doesn't stall the frame it first appears in. Keep the object hidden until the promise resolves.
  // compileAsync only covers the colour pass, so shadow casters also get their shadow-map depth variant compiled: their
  // materials are briefly swapped for the depth material WebGLShadowMap would pick (same program cache key).
  const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
  const depthBase = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), depthVariants = new Map();
  const depthFor = (o, m) => {
    const side = m.shadowSide ?? SHADOW_SIDE[m.side];
    let d = o.customDepthMaterial;
    if (!d) {
      const key = `${side}|${!!m.map}|${!!m.alphaMap}|${m.alphaTest > 0}|${!!(m.displacementMap && m.displacementScale)}`;
      d = depthVariants.get(key);
      if (!d) { d = depthBase.clone(); depthVariants.set(key, d); }
    }
    d.side = side; d.map = m.map; d.alphaMap = m.alphaMap; d.alphaTest = m.alphaTest;
    d.displacementMap = m.displacementMap; d.displacementScale = m.displacementScale;
    return d;
  };
  ctx.warmBuffers = (obj, o) => warmBuffers(renderer, obj, o);
  ctx.warmShaders = (obj) => {
    // three.js draws see-through double-sided materials twice and re-resolves their shader program both times; the thin
    // sheets that use it here (water, light cones, glass) look the same in one pass
    obj.traverse((o) => { for (const m of o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []) if (m.transparent && m.side === THREE.DoubleSide) m.forceSinglePass = true; });
    if (!renderer.compileAsync) return Promise.resolve();
    const swapped = [];
    try {
      renderer.setRenderTarget(post?.scenePass?.sceneRT || null);
      const p1 = renderer.compileAsync(obj, camera, scene);
      let p2 = Promise.resolve();
      if (renderer.shadowMap.enabled) {
        obj.traverse((o) => {
          if (!o.castShadow || !o.material || !(o.isMesh || o.isPoints || o.isLine)) return;
          swapped.push([o, o.material]);
          o.material = Array.isArray(o.material) ? o.material.map((m) => depthFor(o, m)) : depthFor(o, o.material);
        });
        // the shadow pass renders with no scene (so no fog): match that or the program key differs
        const fog = scene.fog; scene.fog = null;
        // and only visit the swapped casters (a fog-less compile of everything else would add useless variants)
        const casters = { traverse: (cb) => { for (const [o] of swapped) cb(o); }, traverseVisible() {} };
        try { if (swapped.length) p2 = renderer.compileAsync(casters, camera, scene); } finally { scene.fog = fog; }
      }
      return Promise.race([Promise.all([p1, p2]).catch(() => {}), new Promise((r) => setTimeout(r, 6000))]);
    } catch (e) { return Promise.resolve(); }
    finally { for (const [o, m] of swapped) o.material = m; renderer.setRenderTarget(null); }
  };
  Object.assign(ctx, { player, sky, post, weather, collectibles, collision }); // debugging handles
  // walk-in interiors of major buildings (built lazily on first entry) — optional module
  try {
    const { initInteriors } = await import('./interiors/index.js');
    // interior modules load in the background after 'ready' (see loadAll below); the board gains 'Inside:' rows then
    interiors = await initInteriors(ctx, { player, collision, weather, sky, ui, onList: (list) => ui.setDestinations?.(DEST.map(([id, name, sub]) => ({ id, name, sub })).concat(list.map((it) => ({ id: '@in:' + it.key, name: 'Inside: ' + it.name, sub: 'Walk-in interior' })))) });
  } catch (e) { console.warn('[interiors] unavailable', e); }
  // moving traffic, cyclists, scooters, squirrels — optional module
  try { const { buildTraffic } = await import('./world/traffic.js'); traffic = ctx.traffic = buildTraffic(ctx); } catch (e) { console.warn('[traffic] unavailable', e); }

  // Bell Tower interaction
  ctx.interact.add({ x: bt.x, z: bt.z, r: 9, prompt: '[E] Ring the Bell Tower', action: () => { audio.bell(0.6); firstNight?.done('bell'); ui.toast('The bells ring out across campus. Nice one.'); } });

  // warm up shaders & first frame
  ctx.progress(0.5, 'Polishing limestone');
  updateEnv(0);
  sky.update(0.016, env, simDate(), weather.state);
  player.updateCamera(camera, 0.016);
  landmarksRes?.prewarm?.();
  performance.mark('boot:objects');
  // Compile shaders behind the loading screen. Post renders the scene into its HDR target, so compile for that target
  // (linear output, no tone mapping): compiling for the canvas built the wrong variants and the first frame then froze
  // for seconds compiling the right ones. compileAsync lets the driver compile in parallel (KHR_parallel_shader_compile).
  try {
    // colour pass + every shadow caster's depth variant (not just what the spawn's shadow frustum happens to cover)
    const p = ctx.warmShaders(scene);
    ctx.progress(0.7, 'Polishing limestone');
    await Promise.race([Promise.all([p, earlyCompile]), new Promise((r) => setTimeout(r, 10000))]);
  } catch { /* ignore */ }
  performance.mark('boot:compiled');
  // send every model and texture to the graphics card now, not the first time you walk up to it
  try { ctx.progress(0.85, 'Raising the flags'); await warmBuffers(renderer, scene); } catch (e) { console.warn('[warm]', e); }
  performance.mark('boot:uploaded');
  // one real frame (shadow maps, bloom, post) so those programs are compiled before play starts too
  try { ctx.progress(0.9, 'Raising the flags'); await tick(); post.render(0.016, env); } catch { /* ignore */ }
  ctx.progress(1, 'Ready');
  ready = true;
  ui.setReady();
  performance.mark('purdue-ready');
  setTimeout(() => interiors?.loadAll?.(), 1500); // fetch walk-in interiors in the background
  cinematic.start();
}

// ---------- environment ----------
// the hour the current time mode asks for: live clock, today's golden hour, or a fixed hour
function modeHour() {
  const m = settings.get('timeMode');
  return m === 'fixed' ? (settings.get('fixedHour') ?? 14) : m === 'golden' ? goldenHour() : localHour();
}
function simDate() {
  const now = new Date();
  if (settings.get('timeMode') === 'live' && simHour === null) return now;
  const cur = localHour(now);
  let d = (simHour ?? modeHour()) - cur;
  return new Date(now.getTime() + d * 3600e3);
}
let simHour = null, simSave = 0;
function updateEnv(dt = 0) {
  const speed = settings.get('timeSpeed') || 1;
  if (speed > 1) {
    if (settings.get('timeMode') !== 'fixed') { settings.set('fixedHour', modeHour()); settings.set('timeMode', 'fixed'); }
    if (simHour === null) simHour = settings.get('fixedHour') ?? 14;
    simHour = (simHour + dt * speed / 3600) % 24;
    if ((simSave += dt) > 1) { simSave = 0; settings.set('fixedHour', +simHour.toFixed(3)); }
    env.hour = simHour;
    return;
  }
  simHour = null;
  env.hour = modeHour();
}
// picking snow on a warm day: show a temperature it could snow at
function shownTempC() {
  const t = liveWeather.tempC;
  return t != null && settings.get('weather') === 'snow' ? Math.min(t, -1) : t;
}
function applyWeatherSetting() {
  if (!weather) return;
  const w = settings.get('weather');
  if (w === 'live') weather.setTarget(liveWeather.kind, liveWeather.ok ? liveWeather.cloud : null);
  else weather.setTarget(w);
  const tC = shownTempC(), tempText = tC != null ? `${Math.round(tC * 9 / 5 + 32)}°F / ${Math.round(tC)}°C` : '—';
  const hour = simHour ?? modeHour();
  ui.setInfo({ timeText: formatClock(hour), night: hour < 5 || hour >= 18, live: w === 'live' && settings.get('timeMode') === 'live', weatherText: w === 'live' ? liveWeather.text : w[0].toUpperCase() + w.slice(1), tempText, online: navigator.onLine });
}

settings.onChange((k, v) => {
  if (k === 'fixedHour' && simHour !== null && Math.abs(v - simHour) > 0.05) simHour = v;
  if (k === 'weather') applyWeatherSetting();
  if (k === 'weather' || k === 'season') { // no leftover snow under summer leaves; in cold months it still melts slowly
    const se = settings.get('season'), m = new Date().getMonth();
    if (settings.get('weather') !== 'snow' && (se === 'spring' || se === 'summer' || se === 'autumn' || (se === 'live' && m >= 3 && m <= 9))) ctx.uniforms.uSnow.value = 0;
  }
  if (k === 'quality') {
    quality = ctx.quality = QUALITY[v];
    dyn.scale = 1; dyn.cool = 3;
    applyPixelRatio();
    onResize();
    sky?.setShadows(quality);
    post?.apply(quality);
    ui.toast('Graphics changed. Reload the page to see farther and grow more trees.', 4);
  }
});

// ---------- play / pause ----------
function lockPointer() { try { renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch { /* not allowed here */ } }
ui.onPlay(() => {
  if (!ready) return;
  audio.unlock();
  ui.hideMenu();
  if (!boot.welcomed && !matchMedia('(prefers-reduced-motion: reduce)').matches) arrive = { p: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov, t: 0 };
  cinematic?.stop();
  softPaused = false; resumeEl?.classList.remove('on');
  playing = true;
  player.enabled = true;
  renderer.domElement.focus();
  if (!matchMedia('(pointer: coarse)').matches) lockPointer();
  if (!boot.welcomed && !beginFirstNight()) { boot.welcomed = true; ui.toast('Welcome to Purdue! Twelve golden trains are hiding on campus.' + (matchMedia('(pointer: coarse)').matches ? '' : ' The cheat sheet is bottom right.'), 6); }
});
const _to = new THREE.Vector3(), _toQ = new THREE.Quaternion();
function glideIn(dt) {
  const a = arrive; a.t += dt / 2.6;
  if (a.t >= 1 || a.p.distanceTo(camera.position) > 220) { arrive = null; camera.updateProjectionMatrix(); return; } // too far to fly: plain cut
  const k = a.t * a.t * a.t * (a.t * (a.t * 6 - 15) + 10);
  _to.copy(camera.position); _toQ.copy(camera.quaternion);
  camera.position.lerpVectors(a.p, _to, k);
  camera.quaternion.slerpQuaternions(a.q, _toQ, k);
  const fov = camera.fov; camera.fov = a.fov + (fov - a.fov) * k; camera.updateProjectionMatrix(); camera.fov = fov;
}
// First visit: the arrival view gets a beat to itself (plate, hint strip, cheat sheet and notes hold back), then a
// notebook slip suggests one thing at a time. Returning players get the plain welcome note instead.
let firstNight = null;
function beginFirstNight() {
  const uiRoot = document.querySelector('.pu-root');
  if (!uiRoot) return false;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const fn = createFirstNight(uiRoot, { touch: coarse, sfx: () => audio.bell?.(0.12) });
  if (!fn.active) return false;
  boot.welcomed = true; firstNight = fn;
  uiRoot.classList.add('is-arriving', 'is-arriving-2');
  setTimeout(() => fn.show(), 3000);
  setTimeout(() => uiRoot.classList.remove('is-arriving-2'), 7000);
  const x0 = player.pos.x, z0 = player.pos.z, tEnd = performance.now() + 9000;
  const settle = setInterval(() => { // the place sign waits for the first steps
    if (performance.now() < tEnd && Math.hypot(player.pos.x - x0, player.pos.z - z0) < 1.5) return;
    clearInterval(settle); uiRoot.classList.remove('is-arriving');
  }, 200);
  const iv = setInterval(() => {
    if (!fn.active) { clearInterval(iv); firstNight = null; return; }
    if (!playing) return;
    if (Math.hypot(player.pos.x - x0, player.pos.z - z0) > 7) fn.done('walk');
    if (document.querySelector('.pu-dlg.is-on')) fn.done('talk');
    if (collectibles.count > 0) fn.done('train');
    if (player.gadget !== 'walk') fn.done('ride');
  }, 350);
  return true;
}
// Light pause: losing mouse capture (a stall, a notification, alt-tab, one Esc) no longer throws you back to the
// station menu. The campus keeps rendering, and any click or key picks up where you left off. Esc again = full menu.
let softPaused = false;
const resumeEl = document.getElementById('resume');
function softPause() {
  if (!playing || softPaused) return;
  softPaused = true;
  player.enabled = false;
  player.keys.clear();
  resumeEl?.classList.add('on');
}
function resume() {
  if (!softPaused) return;
  softPaused = false;
  player.enabled = true;
  resumeEl?.classList.remove('on');
  audio.unlock();
  renderer.domElement.focus();
  if (!matchMedia('(pointer: coarse)').matches && document.pointerLockElement !== renderer.domElement) lockPointer();
}
resumeEl?.addEventListener('pointerdown', (e) => { e.preventDefault(); resume(); });
function pause() {
  softPaused = false;
  resumeEl?.classList.remove('on');
  if (!playing) return;
  playing = false;
  player.enabled = false;
  player.keys.clear();
  if (photo) togglePhoto();
  ui.showMenu(true);
  cinematic?.start();
}
// ---------- travel / respawn ----------
// "38 m south, facing north" lands these three behind the building with your nose on the brick
const ARRIVE = { engineeringFountain: { x: 28.5, z: -108, yaw: 0.2 }, elliott: { x: -39.2, z: -23.6, yaw: 0.683 }, hovde: { x: 0.9, z: -132.9, yaw: 2.26 }, memorialUnion: { x: 251.9, z: 330, yaw: 0 }, armstrong: { x: 15.7, z: -430.5, yaw: 2.19 } };
function travelTo(id) {
  if (typeof id === 'string' && id.startsWith('@in:')) { interiors?.enter(id.slice(4), 0); return; }
  interiors?.leaveSilently();
  const L = ctx.data.landmarks, bt = L.bellTower || { x: 0, z: 0 };
  if (photo) togglePhoto();
  player.gliding = false; player.vel.set(0, 0, 0);
  if (id === 'spawn') { player.spawn(bt.x + SPAWN.dx, bt.z + SPAWN.dz, SPAWN.yaw, SPAWN.pitch); ui.toast?.('Back at the Bell Tower', 2); return; }
  if (id === '@sky') {
    player.spawn(bt.x, bt.z + 60, 0); player.pos.y = 250; player.grounded = false;
    player.setGadget('glider'); ui.toast?.('Glider deployed. Enjoy the view!', 3); return;
  }
  let x, z, look = 0;
  if (id === 'boilermaker') { x = 199; z = 221; look = 1.4; } // beside the train, not under it
  else {
    const lm = L[id]; if (!lm) return;
    // stand back from the landmark on its south side, facing it
    const back = id === 'rossAde' ? 42 : id === 'mackey' ? 95 : lm.p ? 38 : 14;
    x = lm.x; z = lm.z + back; look = 0;
    const ap = lm.approach || ARRIVE[id]; // landmark-provided viewpoint, else a hand-picked spot out front
    if (ap) { x = ap.x; z = ap.z; look = ap.yaw ?? 0; }
  }
  player.spawn(x, z, look);
  ui.toast?.(`Arrived: ${DEST_NAMES[id] || id}`, 2.2);
}
const DEST_NAMES = { airport: 'Purdue University Airport (KLAF)', greek: 'Greek houses · Waldron St', gateway: 'Gateway to the Future', bookstore: 'University Book Store', engineeringFountain: 'Engineering Fountain', hovde: 'Hovde Hall', elliott: 'Elliott Hall of Music', memorialUnion: 'Purdue Memorial Union', boilermaker: 'Boilermaker Special', blockP: 'Unfinished Block P', loebFountain: 'Loeb Fountain', johnPurdueStatue: 'John Purdue Statue', armstrong: 'Neil Armstrong Hall', mackey: 'Mackey Arena', rossAde: 'Ross–Ade Stadium' };
addEventListener('ui:travel', (e) => {
  if (!ready) return;
  travelTo(e.detail?.id);
  if (softPaused) resume();
  if (!playing) { cinematic?.stop(); ui.hideMenu(); playing = true; player.enabled = true; audio.unlock(); if (!matchMedia('(pointer: coarse)').matches) lockPointer(); }
});

// go to a searched address / building: nearest open ground, facing the target
function gotoPoint(x, z, name) {
  interiors?.leaveSilently();
  if (photo) togglePhoto();
  const free = (px, pz) => !collision.solidAt(px, 1.0, pz) && !collision.solidAt(px, 1.8, pz) && collision.groundAt(px, pz, 2) < 0.6;
  // open = free here and in a ring around, so you don't arrive wedged against a wall or in a hedge
  const open = (px, pz, rr = 2.5) => free(px, pz) && [0, 1, 2, 3, 4, 5].every((k) => free(px + Math.cos(k * 1.047) * rr, pz + Math.sin(k * 1.047) * rr));
  let sx = x, sz = z;
  if (!open(x, z)) {
    // walk outward on 24 rays; on each, find where the building ends, then stand ~12 m beyond it
    let best = null, bestR = 1e9;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
      let edge = -1;
      for (let r = 2; r <= 120; r += 2) if (free(x + cx * r, z + cz * r)) { edge = r; break; }
      if (edge < 0) continue;
      for (const back of [12, 9, 6, 15, 3]) {
        const r = edge + back, px = x + cx * r, pz = z + cz * r;
        if (open(px, pz)) { if (r < bestR) { bestR = r; best = [px, pz]; } break; }
      }
    }
    if (best) [sx, sz] = best;
  }
  const dx = x - sx, dz = z - sz;
  player.spawn(sx, sz, Math.hypot(dx, dz) > 0.5 ? Math.atan2(-dx, -dz) : player.yaw);
  ui.toast?.(`Arrived: ${name}`, 2.5);
}
addEventListener('ui:goto', (e) => {
  if (!ready || !e.detail) return;
  gotoPoint(+e.detail.x, +e.detail.z, e.detail.name || 'destination');
  if (softPaused) resume();
  if (!playing) { cinematic?.stop(); ui.hideMenu(); playing = true; player.enabled = true; audio.unlock(); if (!matchMedia('(pointer: coarse)').matches) lockPointer(); }
});

function togglePhoto() {
  photo = !photo;
  player.setPhoto(photo, camera);
  ui.setHudVisible?.(!photo);
  ui.setPhotoHints?.(photo);
  document.getElementById('osm-credit').style.opacity = photo ? '0' : '';
  if (!photo) ui.toast?.('Camera’s back in your bag', 1.5);
}
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === renderer.domElement;
  if (locked) { if (softPaused) resume(); return; }
  if (playing && !photo && !ui.isMapOpen?.() && !ui.isMenuOpen?.() && !matchMedia('(pointer: coarse)').matches) softPause();
});
addEventListener('keydown', (e) => {
  if (e.target?.matches?.('input, textarea, select') && e.code !== 'Escape') return;   // typing in a field
  if (e.code === 'Escape') {
    if (ui.handleEscape?.()) return;
    if (playing) pause();
    return;
  }
  if (!playing) return;
  if (softPaused) { if (!e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && e.code !== 'Tab') resume(); return; }
  if (e.code === 'KeyT') {
    const h = modeHour();
    settings.set('timeMode', 'fixed');
    settings.set('fixedHour', (Math.floor(h) + 1) % 24);
    ui.toast(`Time set to ${formatClock((Math.floor(h) + 1) % 24)}`, 1.6);
  }
  if (e.code === 'KeyF') settings.set('showFps', !settings.get('showFps'));
  if (e.code === 'KeyP') togglePhoto();
  if (e.code === 'KeyR' && !photo) travelTo('spawn');
  if (e.code === 'Enter' && photo) captureNext = true;
  if (e.code === 'KeyE' && currentInteract && !player.driving && !player.flying) currentInteract.action();
});

addEventListener('ui:mapchange', (e) => {
  if (!playing) return;
  player.keys.clear();
  if (!e.detail?.open && !matchMedia('(pointer: coarse)').matches) lockPointer();
});

function onResize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  const s = renderer.getDrawingBufferSize(new THREE.Vector2());
  post?.setSize(innerWidth, innerHeight);
  post?.ao?.setSize?.(s.x, s.y);
}
addEventListener('resize', onResize);

// ---------- adaptive resolution ----------
// Holds the frame rate up on slower GPUs by lowering the internal render resolution a step at a time (down to 55%),
// and raising it again when there is headroom. Measured from real frame times while playing.
const dyn = { scale: 1, acc: 0, n: 0, cool: 3, slow: 0 };
function basePixelRatio() { return Math.min(devicePixelRatio, quality.pixelRatio); }
function applyPixelRatio() {
  const pr = Math.max(0.5, basePixelRatio() * dyn.scale);
  if (Math.abs(renderer.getPixelRatio() - pr) < 0.01) return;
  renderer.setPixelRatio(pr);
  post?.composer?.setPixelRatio(pr);
  onResize();
}
function adaptResolution(rawDt) {
  if (!playing || softPaused || document.hidden || rawDt > 0.5) return;   // ignore hitches from tab switches/loading
  dyn.acc += rawDt; dyn.n++;
  dyn.cool -= rawDt;
  if (dyn.acc < 1) return;
  const f = dyn.n / dyn.acc; dyn.acc = 0; dyn.n = 0;
  if (dyn.cool > 0) return;
  if (dyn.trial) {                    // a lower resolution only helps when pixels are the bottleneck: keep it if it did, else undo it
    const t = dyn.trial; dyn.trial = null;
    if (f < t.f * 1.05) { dyn.scale = t.scale; dyn.hold = performance.now() + 60000; applyPixelRatio(); return; }
  }
  if (f < 48 && dyn.scale > 0.55 && performance.now() > (dyn.hold || 0)) { dyn.trial = { f, scale: dyn.scale }; dyn.scale = Math.max(0.55, dyn.scale - 0.15); dyn.cool = 1; applyPixelRatio(); }
  else if (f > 58 && dyn.scale < 1) { dyn.scale = Math.min(1, dyn.scale + 0.05); dyn.cool = 4; applyPixelRatio(); }
}

// ---------- loop ----------
const clock = new THREE.Clock();
let labelTimer = 0, infoTimer = 0, currentLabel = null, currentInteract = null, lastChimeHour = null;
let fpsAcc = 0, fpsFrames = 0, fps = 60, lastStepPhase = 0;

function nearestLabel(p) {
  let best = null, bd = Infinity;
  for (const l of ctx.labels.list) {
    const d = (l.x - p.x) ** 2 + (l.z - p.z) ** 2;
    if (d < l.r * l.r && d < bd) { bd = d; best = l; }
  }
  return best;
}

// One-time automatic quality detection: measure real frame rate during the first seconds of play.
const tune = { start: 0, frames: 0 };
function autoTune() {
  if (settings.get('autoTuned') || document.hidden) return;
  const now = performance.now();
  if (!tune.start) { tune.start = now + 2500; return; }   // let shaders/textures settle first
  if (now < tune.start) return;
  tune.frames++;
  const secs = (now - tune.start) / 1000;
  if (secs < 4) return;
  const avg = tune.frames / secs;
  const order = ['low', 'medium', 'high', 'ultra'];
  let i = order.indexOf(settings.get('quality'));
  if (avg < 26 && i > 0) i = Math.max(0, i - (avg < 13 ? 2 : 1));
  settings.set('autoTuned', true);
  if (order[i] !== settings.get('quality')) {
    settings.set('quality', order[i]);
    setTimeout(() => ui.toast(`Set graphics to ${order[i]} so things run smoother. You can change it back in Settings.`, 6), 50);
  }
}

function frame() {
  requestAnimationFrame(frame);
  const rawDt = clock.getDelta();
  adaptResolution(rawDt);
  gameTick(Math.min(0.05, rawDt));
}
// Debugging/profiling: ctx.debugTick(dt) runs one frame synchronously; with ctx.profile = {} each frame adds per-section
// milliseconds to it (ctx.profileSync = true also waits for the GPU after rendering, counted as 'gpu').
ctx.debugTick = (dt = 1 / 60) => gameTick(dt);
let _pt = 0;
const P0 = () => { if (ctx.profile) _pt = performance.now(); };
const P1 = (k) => { if (ctx.profile) { const t = performance.now(); ctx.profile[k] = (ctx.profile[k] || 0) + t - _pt; _pt = t; } };
const _px = new Uint8Array(4);
function gameTick(dt) {
  env.elapsed += dt;
  ctx.uniforms.uTime.value = env.elapsed;
  fpsAcc += dt; fpsFrames++;
  if (fpsAcc > 0.5) { fps = fpsFrames / fpsAcc; fpsAcc = 0; fpsFrames = 0; }
  if (!ready) return;

  P0();
  updateEnv(dt);
  env.overcast = weather.state.overcast;
  if (playing) {
    player.update(dt, env);
    if (traffic && !player.driving && !player.flying) traffic.pushOut(player.pos, 0.32);
    player.updateCamera(camera, dt);
    if (arrive) glideIn(dt);
    env.player.copy(player.pos);
    drainPlayerEvents();
  } else if (cinematic?.update(dt, camera)) {
    env.player.copy(cinematic.focus);
  } else {
    player.yaw += dt * 0.03;
    player.updateCamera(camera, dt);
  }
  if (ctx.debugCam) { ctx.debugCam(camera); env.player.set(camera.position.x, 0, camera.position.z); } // console debugging hook
  P1('player');
  weather.update(dt, env);
  sky.update(dt, env, simDate(), weather.state);
  P1('sky');
  interiors?.update(dt, env);
  worldRes?.update?.(dt, env);
  P1('world');
  if (traffic) {
    traffic.update(dt, env);
    const ev = ctx.trafficEvents;
    if (ev && ev.length) {
      const h = traffic.lastHorn, d = h ? Math.hypot(h.x - camera.position.x, h.z - camera.position.z) : 30;
      if (playing && !softPaused) audio.horn?.(0.1 * Math.max(0, 1 - d / 120), !!h?.bus);
      ev.length = 0;
    }
  }
  P1('traffic');
  landmarksRes?.update?.(dt, env);
  P1('landmarks');
  for (const u of updaters) u(dt, env);
  P1('updaters');

  if (playing) autoTune();
  if (playing) {
    const got = collectibles.update(dt, env, player.pos);
    if (got) {
      audio.chime();
      ui.setCollectibles(collectibles.count, collectibles.total);
      ui.markCollectibles(collectibles.markers());
      ui.toast(collectibles.count === collectibles.total
        ? '🏆 All 12 Boilermaker Specials found! Boiler Up!'
        : `Found a golden Boilermaker Special ${got.hint} — ${collectibles.count}/${collectibles.total}`, 4.5);
    }
    // footsteps (fallback when the character doesn't report foot plants)
    if (player.grounded && player.speed > 1 && performance.now() - stepByCallback > 1500) {
      const ph = Math.floor(player.character.phase / Math.PI);
      if (ph !== lastStepPhase) { lastStepPhase = ph; playStep(ph & 1 ? 'R' : 'L', 1); }
    }
    const sp3 = Math.hypot(player.speed, player.vel.y);
    audio.setGadgetSound?.(player.thrust, Math.max(0, Math.min(1, (sp3 - 9) / 18)) * (player.grounded ? 0.4 : 1), player.gadget === 'board' && player.grounded ? Math.min(1, player.speed / 12) : 0);
    if (player.driving !== wasDriving) { wasDriving = player.driving; ui.setGadget?.({ active: player.driving ? 'drive' : player.gadget }); }
    if (player.gadget !== 'walk' && !player.driving) ui.setGadget?.({ active: player.gadget, fuel: player.fuel, flying: !player.grounded, gliding: player.gliding, grounded: player.grounded });
  } else audio.setGadgetSound?.(0, 0, 0);
  { const e = player?.vehicle?.engine; audio.setEngine?.(e?.rpm || 0, e?.throttle || 0, !!(playing && !softPaused && player.driving && e?.on !== false)); }
  audio.update?.(dt, env);
  // fountains: water noise by distance
  {
    const L = ctx.data.landmarks; let w = 0;
    for (const k of ['engineeringFountain', 'loebFountain', 'purdueMemorialFountain']) {
      const f = L[k]; if (!f) continue;
      const d = Math.hypot(camera.position.x - f.x, camera.position.z - f.z);
      w = Math.max(w, Math.max(0, 1 - d / (k === 'engineeringFountain' ? 70 : 45)));
    }
    audio.setWater?.(w * w * 0.16);
  }

  labelTimer -= dt;
  if (labelTimer <= 0) {
    labelTimer = 0.25;
    const l = settings.get('showLabels') !== false ? nearestLabel(player.pos) : null;
    const name = l ? l.name : null;
    if (name !== currentLabel) { currentLabel = name; ui.setLabel(name); }
    let it = null;
    const zone = interiors?.current || null;
    if (!player.flying) for (const i of ctx.interact.list) if ((i.zone || null) === zone && (i.x - player.pos.x) ** 2 + (i.z - player.pos.z) ** 2 < i.r * i.r) { it = i; break; }
    if (it !== currentInteract) { currentInteract = it; ui.setPrompt(it ? it.prompt : null); }
  }

  infoTimer -= dt;
  if (infoTimer <= 0) {
    infoTimer = 5;
    applyWeatherSetting();
    { const w = (liveWeather.wind || 10) / 3.6 * (weather.state.kind === 'storm' ? 2 : 1); ctx.uniforms.uWind.value.set(w * 0.92, w * 0.38); }
    const bt = ctx.data.landmarks.bellTower;
    const d = Math.hypot(player.pos.x - bt.x, player.pos.z - bt.z);
    audio.setBeds?.(0.04 + (weather.state.kind === 'rain' ? 0.02 : 0) + (liveWeather.wind || 3) * 0.002, weather.state.kind === 'rain' ? 0.09 * weather.state.intensity : 0);
    // Bell Tower strikes the hour (live clock only)
    const h = Math.floor(localHour());
    if (settings.get('timeMode') === 'live' && lastChimeHour !== null && h !== lastChimeHour && audio.ac) {
      const strikes = ((h + 11) % 12) + 1, g = Math.max(0, 0.7 - d / 1600);
      for (let i = 0; i < strikes; i++) audio.bell(g, i * 2.4);
      ui.toast(`The Bell Tower strikes ${strikes}`, 3);
    }
    lastChimeHour = h;
  }

  ui.updateHUD({ x: player.pos.x, z: player.pos.z, heading: player.yaw, hour: env.hour, weather: env.weather, tempC: shownTempC(), fps, firstPerson: player.mode === 'first' && !photo,
    altitude: player.pos.y + (player.grounded ? 0 : 0), speed: Math.hypot(player.speed, player.vel.y) });
  cullInstances(camera);
  P1('misc');
  post.render(dt, env);
  P1('render');
  if (ctx.profile && ctx.profileSync) { const gl = renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, _px); P1('gpu'); }
  if (!frame.marked) { frame.marked = true; performance.mark('purdue-first-frame'); }
  if (captureNext) { captureNext = false; savePhoto(); }
}

let stepByCallback = -1e9, wasDriving = false;
function playStep(foot, k = 1) {
  if (!playing || softPaused || !player.grounded || player.gadget === 'board' || player.driving || player.flying) return;
  const run = Math.max(0, Math.min(1, (player.speed - 3) / 4));
  let s = surface ? surface.at(player.pos.x, player.pos.z, player.pos.y) : 'concrete';
  if (env.snow > 0.3 && s !== 'stone') s = 'snow';
  else if (env.wet > 0.35 && s !== 'grass') {
    // puddles: a stable pattern on the ground, more of them the wetter it is
    const h = Math.sin(Math.floor(player.pos.x / 1.7) * 12.9898 + Math.floor(player.pos.z / 1.7) * 78.233) * 43758.5453;
    if (h - Math.floor(h) < env.wet * 0.5) s = 'wet';
  }
  audio.step((0.11 + run * 0.07) * Math.max(0.4, Math.min(1.2, k)), s, run, foot);
}

function drainPlayerEvents() {
  for (const ev of player.events) {
    if (ev === 'jump') audio.jump();
    else if (ev.startsWith('land:')) audio.land(+ev.slice(5));
    else if (ev === 'deploy') audio.deploy();
    else if (ev === 'stow') audio.stow();
    else if (ev === 'enter') { audio.trainDoor?.(true); ui.toast?.('All aboard the Boilermaker Special! Go on, press G. You know you want to.', 6); }
    else if (ev === 'exit') audio.trainDoor?.(false);
    else if (ev === 'whistle') audio.whistle();
    else if (ev === 'bell') audio.trainBell?.();
    else if (ev.startsWith('crash:')) audio.land(0.6 + 1.4 * +ev.slice(6));
    else if (ev === 'updraft') { audio.updraft(); ui.toast?.('Updraft! Lean with A and D.', 2.5); }
  }
  player.events.length = 0;
}

function savePhoto() {
  audio.shutter?.();
  renderer.domElement.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `purdue-simulator-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    ui.toast?.('Photo saved. That one’s going on the wall.', 2);
  }, 'image/png');
}

boot().catch((e) => { console.error(e); fatal(`Failed to load the campus: ${e.message}`); });
requestAnimationFrame(frame);
