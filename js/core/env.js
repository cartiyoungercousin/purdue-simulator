// West Lafayette clock, real solar position and live weather.
import * as THREE from 'three';

export const TZ = 'America/Indiana/Indianapolis';
const LAT = 40.4274, LON = -86.9141;
const fmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', hour: 'numeric', minute: 'numeric', second: 'numeric' });

export function localHour(date = new Date()) {
  const parts = fmt.formatToParts(date);
  const g = (t) => +parts.find((p) => p.type === t).value;
  return g('hour') + g('minute') / 60 + g('second') / 3600;
}

export function formatClock(hour) {
  const h = Math.floor(hour) % 24, m = Math.floor((hour % 1) * 60);
  const ap = h < 12 ? 'AM' : 'PM';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ap}`;
}

// NOAA-style solar position. Returns { elevation, azimuth } in radians (azimuth clockwise from north).
export function solarPosition(date) {
  const rad = Math.PI / 180;
  const jd = date.getTime() / 86400000 + 2440587.5;
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * rad;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const eps = (23.439 - 0.0000004 * n) * rad;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const lst = (gmst * 15 + LON) * rad;
  const H = lst - ra;
  const lat = LAT * rad;
  const elevation = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
  const azimuth = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(H));
  return { elevation, azimuth: (azimuth + 2 * Math.PI) % (2 * Math.PI) };
}

// Today's golden hour in West Lafayette: the local afternoon hour when the sun sinks to ~6.5° (warm, long light).
// Cached per calendar day; works in any season (≈4:35 PM in December, ≈8:15 PM in June).
let goldenCache = { day: '', h: 16.6 };
export function goldenHour(now = new Date()) {
  const day = now.toDateString();
  if (goldenCache.day === day) return goldenCache.h;
  const cur = localHour(now), target = 6.5 * Math.PI / 180;
  let h = 16.6;
  for (let t = 12; t < 21.5; t += 1 / 30) {
    if (solarPosition(new Date(now.getTime() + (t - cur) * 3600e3)).elevation < target) { h = t; break; }
  }
  goldenCache = { day, h };
  return h;
}

export function dirFromAngles(elevation, azimuth, out = new THREE.Vector3()) {
  const c = Math.cos(elevation);
  return out.set(Math.sin(azimuth) * c, Math.sin(elevation), -Math.cos(azimuth) * c);
}

// Approximate moon: opposite-ish of the sun, offset by lunar phase.
export function moonPhase(date) {
  const synodic = 29.530588853;
  const ref = Date.UTC(2000, 0, 6, 18, 14) / 86400000;
  return (((date.getTime() / 86400000 - ref) % synodic) + synodic) % synodic / synodic; // 0 new, 0.5 full
}

const WMO = (c) => {
  if (c == null) return 'clear';
  if (c <= 1) return 'clear';
  if (c <= 3) return 'cloudy';
  if (c === 45 || c === 48) return 'fog';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  if (c >= 95) return 'storm';
  return 'rain';
};
const WMO_TEXT = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Rain showers', 81: 'Rain showers', 82: 'Violent showers', 85: 'Snow showers', 86: 'Snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm', 99: 'Thunderstorm' };

export class LiveWeather {
  constructor() {
    this.kind = 'clear'; this.text = 'Clear'; this.tempC = null; this.cloud = 0; this.wind = 3; this.ok = false;
    this.fetch();
    setInterval(() => this.fetch(), 15 * 60 * 1000);
  }
  async fetch() {
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=40.4237&longitude=-86.9212&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m&timezone=${encodeURIComponent(TZ)}`;
      const r = await fetch(url);
      const j = await r.json();
      const c = j.current;
      this.kind = WMO(c.weather_code);
      this.text = WMO_TEXT[c.weather_code] || 'Clear';
      this.tempC = c.temperature_2m;
      this.cloud = (c.cloud_cover ?? 0) / 100;
      this.wind = c.wind_speed_10m ?? 3;
      this.ok = true;
    } catch { this.ok = false; }
    this.onUpdate?.();
  }
}
