// Persistent settings store. UI reads/writes these; engine listens with onChange.

// Rendering tiers (lighting / post fields owned by the rendering pass):
//  shadows/cascades: 0 = none, 1 = one view-fitted map (medium), 2 = near + far cascade (high/ultra) packed in one
//  atlas of (shadowMapSize·cascades) × shadowMapSize
//  ao: false | 'half' | 'full' depth-only GTAO;  probe: dynamic reflection probe of the campus in scene.environment
//  fogMode: 'simple' (uniform haze) | 'aerial' (view-direction + height-aware scattering); fog = density multiplier
export const QUALITY = {
  low:    { name: 'low',    pixelRatio: 0.75, shadows: false, cascades: 0, shadowMapSize: 1024, ao: false,  aoStrength: 0,    probe: false, probeSize: 0,   msaa: 0, bloom: false, fogMode: 'simple', drawDistance: 650,  treeDensity: 0.45, anisotropy: 2,  detail: 'low',  fog: 1.4 },
  medium: { name: 'medium', pixelRatio: 1.0,  shadows: true,  cascades: 1, shadowMapSize: 2048, ao: false,  aoStrength: 0,    probe: false, probeSize: 0,   msaa: 4, bloom: true,  fogMode: 'aerial', drawDistance: 1000, treeDensity: 0.8,  anisotropy: 4,  detail: 'med',  fog: 1.0 },
  high:   { name: 'high',   pixelRatio: 1.25, shadows: true,  cascades: 2, shadowMapSize: 2048, ao: 'half', aoStrength: 0.5,  probe: true,  probeSize: 128, msaa: 4, bloom: true,  fogMode: 'aerial', drawDistance: 1600, treeDensity: 1.0,  anisotropy: 8,  detail: 'high', fog: 0.8 },
  ultra:  { name: 'ultra',  pixelRatio: 2.0,  shadows: true,  cascades: 2, shadowMapSize: 3072, ao: 'full', aoStrength: 0.6,  probe: true,  probeSize: 256, msaa: 4, bloom: true,  fogMode: 'aerial', drawDistance: 2400, treeDensity: 1.0,  anisotropy: 16, detail: 'high', fog: 0.6 },
};

export const DEFAULTS = {
  quality: 'high',            // low | medium | high | ultra
  sensitivity: 1.0,           // mouse sensitivity multiplier 0.2 .. 3
  invertY: false,
  fov: 70,                    // 50 .. 100
  camera: 'third',            // 'first' | 'third'
  timeMode: 'fixed',          // 'fixed' (default: clear sunny early afternoon) | 'golden' (today's golden hour) | 'live' (West Lafayette clock)
  fixedHour: 13,             // 0..24 when timeMode = 'fixed'
  timeSpeed: 1,               // time-lapse multiplier (1, 60, 600)
  weather: 'clear',           // 'live' | 'clear' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'fog'
  season: 'live',             // 'live' (real date) | 'spring' | 'summer' | 'autumn' | 'winter'
  showMinimap: true,
  showLabels: true,
  showFps: false,
  showControls: true,         // in-game controls card (H toggles)
  volume: 0.6,                // sound effects
  music: 0.35,                // background music
  character: {                // customisation
    skin: '#c99a74',
    shirt: '#cfb991',         // old gold
    pants: '#1c1c1c',
    shoes: '#f2f2f2',
    hair: '#2b1d14',
    hat: 'none',              // 'none' | 'cap' | 'hardhat' | 'engineer' (train engineer cap), 'beanie', 'bucket'
    backpack: true,
    hairStyle: 'crop',        // 'crop' | 'buzz' | 'curly' | 'bun' | 'ponytail' | 'long'
    glasses: false,
    build: 'regular',         // 'slim' | 'regular' | 'broad'
    height: 1.05,             // 0.94 .. 1.10 scale (1.05 ~ 6'1")
  },
  collected: [],              // ids of collectibles found
  autoTuned: false,           // first-run automatic quality detection done
};

const KEY = 'purdue-sim-settings-v1';

class Settings {
  constructor() {
    this.listeners = new Set();
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { saved = {}; }
    this.values = { ...structuredClone(DEFAULTS), ...saved, character: { ...DEFAULTS.character, ...(saved.character || {}) } };
    if (!QUALITY[this.values.quality]) this.values.quality = DEFAULTS.quality;
    // one-time move to the golden-hour default for players who never changed time or weather
    if (!this.values.goldenDefault) {
      if (saved.timeMode === undefined || (saved.timeMode === 'live' && (saved.weather ?? 'live') === 'live')) { this.values.timeMode = 'golden'; this.values.weather = 'clear'; }
      this.values.goldenDefault = true;
      try { localStorage.setItem(KEY, JSON.stringify(this.values)); } catch { /* private mode */ }
    }
    // one-time move to the clear & sunny early-afternoon default for everyone
    if (!this.values.sunnyDefault) {
      this.values.timeMode = 'fixed'; this.values.fixedHour = 13; this.values.weather = 'clear';
      this.values.sunnyDefault = true;
      try { localStorage.setItem(KEY, JSON.stringify(this.values)); } catch { /* private mode */ }
    }
  }
  get(k) { return this.values[k]; }
  set(k, v) {
    this.values[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(this.values)); } catch { /* private mode */ }
    for (const fn of this.listeners) fn(k, v, this.values);
  }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  reset() { for (const k of Object.keys(DEFAULTS)) if (k !== 'collected') this.set(k, structuredClone(DEFAULTS[k])); }
  get quality() { return QUALITY[this.values.quality]; }
}

export const settings = new Settings();
