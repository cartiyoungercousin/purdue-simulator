// Inline SVG icon strings (stroke = currentColor).

/** Boilermaker Special: locomotive-styled truck — cowcatcher, boiler, stack, bell, cab. */
export const TRAIN_ICON = `<svg class="pu-ico-train" viewBox="0 0 48 26" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
<path d="M3 19 L8 13 H11"/><path d="M11 9 H30 V19 H8"/><path d="M11 9 V13"/>
<path d="M14 9 V4.5 H18 V9"/><path d="M13.3 4.5 H18.7"/><path d="M22 9 V7 a1.6 1.6 0 0 1 3.2 0 V9"/>
<path d="M30 5 H43 V19 H30 Z"/><path d="M32.5 7.5 H40.5 V12 H32.5 Z"/><path d="M29 3.6 H44.5"/>
<path d="M11 13 H30" opacity=".55"/><circle cx="14" cy="20.5" r="3.2"/><circle cx="25" cy="20.5" r="3.2"/><circle cx="38" cy="20.5" r="3.2"/>
<path d="M14 20.5 L38 20.5" opacity=".55"/><path d="M1.5 23.8 H46.5" opacity=".45"/></svg>`;

export const NORTH_ARROW = `<svg class="pu-north" viewBox="0 0 60 60" fill="none" stroke="currentColor" stroke-width="1" aria-hidden="true">
<circle cx="30" cy="32" r="18"/><circle cx="30" cy="32" r="21.5" stroke-width=".5" opacity=".6"/>
<path d="M30 8 L37 40 L30 34 L23 40 Z" stroke-linejoin="round"/><path d="M30 8 L30 34 L23 40 Z" fill="currentColor"/>
<path d="M30 50 V56 M8.5 32 H12 M48 32 H51.5" opacity=".7"/>
<text x="30" y="5.5" text-anchor="middle" font-size="7" fill="currentColor" stroke="none" font-family="inherit">N</text></svg>`;

export const CLOSE_ICON = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><path d="M3 3 L13 13 M13 3 L3 13"/></svg>`;
export const ARROW_RIGHT = `<svg viewBox="0 0 28 12" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M0 6 H26 M20 1 L26 6 L20 11"/></svg>`;

const W = {
  clear: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  cloudy: '<path d="M7 18.5h10.5a3.8 3.8 0 0 0 .4-7.6 5.6 5.6 0 0 0-10.8-1A4.4 4.4 0 0 0 7 18.5z"/>',
  rain: '<path d="M7 14.5h10.5a3.8 3.8 0 0 0 .4-7.6 5.6 5.6 0 0 0-10.8-1A4.4 4.4 0 0 0 7 14.5z"/><path d="M8.5 17.5l-1.2 3M12.5 17.5l-1.2 3M16.5 17.5l-1.2 3"/>',
  snow: '<path d="M7 14h10.5a3.8 3.8 0 0 0 .4-7.6 5.6 5.6 0 0 0-10.8-1A4.4 4.4 0 0 0 7 14z"/><path d="M8 18.5h.01M12 20h.01M16 18.5h.01M10 21.5h.01M14 21.5h.01" stroke-width="2.2"/>',
  storm: '<path d="M7 13.5h10.5a3.8 3.8 0 0 0 .4-7.6 5.6 5.6 0 0 0-10.8-1A4.4 4.4 0 0 0 7 13.5z"/><path d="M12.8 15 L10.6 18.6 H13.4 L11.4 22.2"/>',
  fog: '<path d="M4 9h16M2.5 13h19M5 17h14M7.5 21h9"/>',
  live: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.2 2"/>',
};
export function weatherIcon(kind) {
  return `<svg class="pu-ico-wx" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${W[kind] || W.cloudy}</svg>`;
}

/** Map a free-text weather description to an icon kind. */
export function weatherKind(text) {
  const t = String(text || '').toLowerCase();
  if (/snow|sleet|flurr|ice/.test(t)) return 'snow';
  if (/storm|thunder|lightning/.test(t)) return 'storm';
  if (/rain|drizzle|shower/.test(t)) return 'rain';
  if (/fog|mist|haze|smoke/.test(t)) return 'fog';
  if (/cloud|overcast/.test(t)) return 'cloudy';
  if (/clear|sun|fair/.test(t)) return 'clear';
  return 'cloudy';
}

export const HAT_ICONS = {
  none: '<svg viewBox="0 0 40 28" fill="none" stroke="currentColor" stroke-width="1.2"><ellipse cx="20" cy="17" rx="9" ry="9.5"/><path d="M11 15 Q12 7 20 7 Q28 7 29 15 Q25 11 20 11 Q15 11 11 15Z"/></svg>',
  cap: '<svg viewBox="0 0 40 28" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M10 18 Q10 6 20 6 Q30 6 30 18 Z"/><path d="M6 18.5 Q20 24 34 18.5 Q20 15.5 6 18.5Z"/><path d="M20 6 V4.6"/></svg>',
  hardhat: '<svg viewBox="0 0 40 28" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M9 18 Q9 5 20 5 Q31 5 31 18 Z"/><path d="M5 18 H35 V21 H5 Z"/><path d="M20 5 V18 M16 6 V18 M24 6 V18" opacity=".55"/></svg>',
  beanie: '<svg viewBox="0 0 40 28" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M10 20 Q9 7 20 7 Q31 7 30 20 Z"/><path d="M9.5 16.5 H30.5 M9.5 20 H30.5"/><circle cx="20" cy="5" r="2.4"/></svg>',
  bucket: '<svg viewBox="0 0 40 28" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M12 17 Q12 6 20 6 Q28 6 28 17 Z"/><path d="M5 21 Q20 13 35 21 L32 23 Q20 17 8 23 Z"/></svg>',
  engineer: '<svg viewBox="0 0 40 28" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M8 18 Q6 6 20 5 Q34 6 32 18 Z"/><path d="M13 6.5 V18 M18 5.2 V18 M23 5.2 V18 M28 6.5 V18" opacity=".6"/><path d="M12 18 Q20 23 28 18"/></svg>',
};
