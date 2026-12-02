// Seasonal state: a continuous season parameter s (0 = mid-winter, 0.25 spring, 0.5 summer, 0.75 autumn; wraps)
// from the real date ('live') or the 'season' setting, smoothed when it changes. Exposed as
// ctx.uniforms.uSeason (number) and as derived shader factors in WU.uSeasonV = (foliage, autumn, spring, dormant)
// plus WU.uLitter (fallen-leaf amount) and WU.uBare (branch cards visible).
import { WU } from './shaders.js';

const FIXED = { winter: 0.02, spring: 0.3, summer: 0.5, autumn: 0.79 };
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function seasonFromDate(d = new Date()) {
  const y = d.getFullYear();
  const doy = (Date.UTC(y, d.getMonth(), d.getDate()) - Date.UTC(y, 0, 0)) / 864e5;
  return (((doy - 15) / 365) % 1 + 1) % 1; // Jan 15 = 0 (mid-winter), Jul 15 ~ 0.5
}

export function seasonFactors(s, out) {
  const fol = sm(0.15, 0.3, s) * (1 - sm(0.8, 0.93, s));                 // deciduous foliage density
  const aut = Math.max(sm(0.66, 0.8, s), 1 - sm(0.12, 0.22, s));          // autumn colour (and winter-held oak leaves)
  const spr = sm(0.16, 0.24, s) * (1 - sm(0.36, 0.45, s));                // fresh green + blossom
  const dor = Math.max(1 - sm(0.13, 0.28, s), sm(0.8, 0.95, s));          // dormant lawn
  const lit = Math.max(0.06, Math.max(sm(0.72, 0.86, s), 1 - sm(0.08, 0.26, s))); // leaf litter
  out[0] = fol; out[1] = aut; out[2] = spr; out[3] = dor; out[4] = lit;
  return out;
}

export function initSeasons(ctx) {
  const U = ctx.uniforms;
  if (!U.uSeason) U.uSeason = { value: 0.5 };
  const target = () => {
    const v = ctx.settings?.get?.('season') || 'live';
    return FIXED[v] ?? seasonFromDate(new Date());
  };
  let s = target(), goal = s;
  U.uSeason.value = s;
  const f = [0, 0, 0, 0, 0];
  const apply = () => {
    seasonFactors(s, f);
    WU.uSeasonV.value.set(f[0], f[1], f[2], f[3]);
    WU.uLitter.value = f[4];
    WU.uBare.value = Math.min(1, Math.max(0, (0.85 - f[0]) / 0.5));
    U.uSeason.value = s;
  };
  apply();
  try { ctx.settings?.onChange?.((k) => { if (k === 'season') goal = target(); }); } catch { /* optional */ }
  let t = 0;
  return {
    get value() { return s; },
    update(dt) {
      t += dt;
      if (t > 60) { t = 0; goal = target(); } // live mode follows the calendar
      let d = goal - s;
      if (d > 0.5) d -= 1; else if (d < -0.5) d += 1; // shortest way round the year
      if (Math.abs(d) > 1e-4) {
        s += d * Math.min(1, dt * 0.8);
        s = ((s % 1) + 1) % 1;
        apply();
      }
    },
  };
}
