// Purdue Simulator — bootstrap, loading, game loop.
import * as THREE from 'three';
import { settings, QUALITY } from './core/settings.js';
import { CollisionWorld } from './core/collision.js';
import { SkySystem } from './core/sky.js';
import { Player } from './core/player.js';
import { Post } from './core/post.js';
import { WeatherFX } from './core/weather.js';
import { Collectibles } from './core/collectibles.js';
import { Audio } from './core/audio.js';
import { localHour, formatClock, LiveWeather } from './core/env.js';

const PALETTE = {
  gold: 0xcfb991, goldDark: 0x8e6f3e, rush: 0xdaaa00, black: 0x000000, steel: 0x555960,
  brick: 0x8c3f2b, brickDark: 0x6e2f22, brickLight: 0xa65a3f, limestone: 0xd9cfb8, limestoneDark: 0xbfb39a,
  slate: 0x4a4f57, copper: 0x6f9c8a, asphalt: 0x2f3134, concrete: 0xbab5ab, grass: 0x5d7f3a, water: 0x2d5a78,
};

function fatal(msg) {
  const el = document.getElementById('fatal');
  el.style.display = 'flex';
  el.innerHTML = `<div><div style="font-size:28px;font-family:Georgia,serif;margin-bottom:12px">PURDUE SIMULATOR</div>${msg}</div>`;
}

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
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.8;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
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
  uniforms: { uTime: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 } },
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
  const res = await fetch('data/campus.json');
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

let sky, player, post, weather, collectibles, audio, liveWeather, worldRes, landmarksRes;
let ready = false, playing = false;

async function boot() {
  ctx.data = await loadData();
  ui.setData?.(ctx.data);

  audio = ctx.audio = new Audio(settings);
  sky = new SkySystem(ctx);
  weather = new WeatherFX(ctx);
  liveWeather = new LiveWeather();
  liveWeather.onUpdate = () => applyWeatherSetting();

  stage(0.15, 0.55);
  try {
    const { buildWorld } = await import('./world/world.js');
    worldRes = await buildWorld(ctx);
  } catch (e) { console.error('[world] build failed', e); }

  stage(0.7, 0.25);
  let createModel = null;
  try {
    const { buildLandmarks } = await import('./landmarks/index.js');
    landmarksRes = await buildLandmarks(ctx);
    createModel = (await import('./landmarks/boilermakerSpecial.js')).createBoilermakerSpecial;
  } catch (e) { console.error('[landmarks] failed', e); }

  stage(0.95, 0.05);
  ctx.progress(0, 'Hiding the trains');
  await tick();
  collectibles = new Collectibles(ctx, collision, createModel);
  ui.setCollectibles(collectibles.count, collectibles.total);
  ui.markCollectibles(collectibles.markers());

  player = new Player(ctx, collision, renderer.domElement);
  const bt = ctx.data.landmarks.bellTower || { x: 0, z: 0 };
  player.spawn(bt.x + 4, bt.z + 34, 0.12);
  env.player = player.pos;

  post = new Post(ctx);
  Object.assign(ctx, { player, sky, post, weather, collectibles, collision }); // debugging handles

  // Bell Tower interaction
  ctx.interact.add({ x: bt.x, z: bt.z, r: 9, prompt: '[E] Ring the Bell Tower', action: () => { audio.bell(0.6); ui.toast('🔔 The Purdue Bells ring out across campus'); } });

  // warm up shaders & first frame
  ctx.progress(0.5, 'Polishing limestone');
  updateEnv(0);
  sky.update(0.016, env, simDate(), weather.state);
  player.updateCamera(camera, 0.016);
  try { renderer.compile(scene, camera); } catch { /* ignore */ }
  ctx.progress(1, 'Ready');
  ready = true;
  ui.setReady();
}

// ---------- environment ----------
function simDate() {
  const now = new Date();
  if (settings.get('timeMode') !== 'fixed') return now;
  const cur = localHour(now);
  let d = (settings.get('fixedHour') ?? 14) - cur;
  return new Date(now.getTime() + d * 3600e3);
}
function updateEnv() {
  env.hour = settings.get('timeMode') === 'fixed' ? (settings.get('fixedHour') ?? 14) : localHour();
}
function applyWeatherSetting() {
  if (!weather) return;
  const w = settings.get('weather');
  if (w === 'live') weather.setTarget(liveWeather.kind, liveWeather.ok ? liveWeather.cloud : null);
  else weather.setTarget(w);
  const tempText = liveWeather.tempC != null ? `${Math.round(liveWeather.tempC * 9 / 5 + 32)}°F / ${Math.round(liveWeather.tempC)}°C` : '—';
  ui.setInfo({ timeText: formatClock(localHour()), weatherText: w === 'live' ? liveWeather.text : w[0].toUpperCase() + w.slice(1), tempText, online: navigator.onLine });
}

settings.onChange((k, v) => {
  if (k === 'weather') applyWeatherSetting();
  if (k === 'quality') {
    quality = ctx.quality = QUALITY[v];
    renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio));
    onResize();
    sky?.setShadows(quality);
    post?.apply(quality);
    ui.toast('Graphics updated — draw distance & foliage density apply after reload', 4);
  }
});

// ---------- play / pause ----------
function lockPointer() { try { renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch { /* not allowed here */ } }
ui.onPlay(() => {
  if (!ready) return;
  audio.unlock();
  ui.hideMenu();
  playing = true;
  player.enabled = true;
  renderer.domElement.focus();
  if (!matchMedia('(pointer: coarse)').matches) lockPointer();
  if (!boot.welcomed) { boot.welcomed = true; ui.toast('Welcome to Purdue. Find all 12 golden Boilermaker Specials!', 5); }
});
function pause() {
  if (!playing) return;
  playing = false;
  player.enabled = false;
  player.keys.clear();
  ui.showMenu(true);
}
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== renderer.domElement && playing && !ui.isMapOpen?.() && !matchMedia('(pointer: coarse)').matches) pause();
});
addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (ui.handleEscape?.()) return;
    if (playing) pause();
    return;
  }
  if (!playing) return;
  if (e.code === 'KeyT') {
    const h = settings.get('timeMode') === 'fixed' ? settings.get('fixedHour') : Math.floor(localHour());
    settings.set('timeMode', 'fixed');
    settings.set('fixedHour', (Math.floor(h) + 1) % 24);
    ui.toast(`Time set to ${formatClock((Math.floor(h) + 1) % 24)}`, 1.6);
  }
  if (e.code === 'KeyF') settings.set('showFps', !settings.get('showFps'));
  if (e.code === 'KeyE' && currentInteract) currentInteract.action();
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
  if (avg < 24 && i > 0) i = Math.max(0, i - (avg < 15 ? 2 : 1));
  settings.set('autoTuned', true);
  if (order[i] !== settings.get('quality')) {
    settings.set('quality', order[i]);
    setTimeout(() => ui.toast(`Graphics set to ${order[i].toUpperCase()} for a smoother framerate (${Math.round(avg)} fps measured). Change it any time in Settings.`, 6), 50);
  }
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  env.elapsed += dt;
  ctx.uniforms.uTime.value = env.elapsed;
  fpsAcc += dt; fpsFrames++;
  if (fpsAcc > 0.5) { fps = fpsFrames / fpsAcc; fpsAcc = 0; fpsFrames = 0; }
  if (!ready) return;

  updateEnv();
  if (playing) player.update(dt);
  else { player.yaw += dt * 0.03; } // slow idle orbit behind the menu
  player.updateCamera(camera, dt);
  weather.update(dt, env);
  sky.update(dt, env, simDate(), weather.state);
  worldRes?.update?.(dt, env);
  landmarksRes?.update?.(dt, env);
  for (const u of updaters) u(dt, env);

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
    // footsteps
    if (player.grounded && player.speed > 1) {
      const ph = Math.floor(player.character.phase / Math.PI);
      if (ph !== lastStepPhase) { lastStepPhase = ph; audio.step(player.speed > 6 ? 0.07 : 0.045, env.snow); }
    }
  }

  labelTimer -= dt;
  if (labelTimer <= 0) {
    labelTimer = 0.25;
    const l = settings.get('showLabels') !== false ? nearestLabel(player.pos) : null;
    const name = l ? l.name : null;
    if (name !== currentLabel) { currentLabel = name; ui.setLabel(name); }
    let it = null;
    for (const i of ctx.interact.list) if ((i.x - player.pos.x) ** 2 + (i.z - player.pos.z) ** 2 < i.r * i.r) { it = i; break; }
    if (it !== currentInteract) { currentInteract = it; ui.setPrompt(it ? it.prompt : null); }
  }

  infoTimer -= dt;
  if (infoTimer <= 0) {
    infoTimer = 5;
    applyWeatherSetting();
    const bt = ctx.data.landmarks.bellTower;
    const d = Math.hypot(player.pos.x - bt.x, player.pos.z - bt.z);
    audio.setBeds?.(0.04 + (weather.state.kind === 'rain' ? 0.02 : 0) + (liveWeather.wind || 3) * 0.002, weather.state.kind === 'rain' ? 0.09 * weather.state.intensity : 0);
    // Bell Tower strikes the hour (live clock only)
    const h = Math.floor(localHour());
    if (settings.get('timeMode') !== 'fixed' && lastChimeHour !== null && h !== lastChimeHour && audio.ac) {
      const strikes = ((h + 11) % 12) + 1, g = Math.max(0, 0.7 - d / 1600);
      for (let i = 0; i < strikes; i++) audio.bell(g, i * 2.4);
      ui.toast(`🔔 The Bell Tower strikes ${strikes}`, 3);
    }
    lastChimeHour = h;
  }

  ui.updateHUD({ x: player.pos.x, z: player.pos.z, heading: player.yaw, hour: env.hour, weather: env.weather, tempC: liveWeather.tempC, fps, firstPerson: player.mode === 'first' });
  post.render(dt, env);
}

boot().catch((e) => { console.error(e); fatal(`Failed to load the campus: ${e.message}`); });
requestAnimationFrame(frame);
