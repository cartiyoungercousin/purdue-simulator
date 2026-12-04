// Synthesized soundscape (no audio files): a generative music playlist, UI sounds, footsteps,
// bells, fountains, wind/rain beds, birds by day, a distant train horn now and then.

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12); // MIDI -> Hz
const FREQ = new Float32Array(128);
for (let i = 0; i < 128; i++) FREQ[i] = NOTE(i);

// ================================================================== music: data
// The background music is a shuffled playlist of composed-at-runtime "tracks". Each track spec below fixes
// the song's identity (key/mode, tempo, swing, progressions, form, arrangement, instruments); compose() turns
// it into a flat, time-sorted event list with a fresh seed, so melodies vary a little each time it comes round.
//
// Pattern strings are one bar on a 16th-note grid (12 steps in 3/4):
//   chords: x = whole voicing, w = sustain each chord for its full length, 0-9 = voicing note (wraps up an
//           octave), B = low root, D/U = strummed down/up stroke, '-' = hold, '.' = rest
//   bass:   R root, O octave, F fifth, T third, L low fifth, A approach note into the next chord
//   drums:  per voice (k kick, s snare, r rim, h hat, o open hat, z shaker, c clap, b brush): x / o / g = full / medium / ghost
// A pattern may be an array of strings that alternate bar by bar. Missing section = that part sits out.
const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const QUAL = {
  '': [0, 4, 7], m: [0, 3, 7], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], 7: [0, 4, 7, 10], maj9: [0, 4, 7, 11, 14],
  m9: [0, 3, 7, 10, 14], 9: [0, 4, 7, 10, 14], add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], sus2: [0, 2, 7], sus4: [0, 5, 7],
  '7sus': [0, 5, 7, 10], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], m11: [0, 3, 7, 10, 14, 17], 'maj7#11': [0, 4, 7, 11, 18],
  13: [0, 4, 10, 14, 21], 69: [0, 4, 7, 9, 14],
};
const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10],
};
const DR = {
  pop:      { k: 'x.....x.x.......', s: '....x.......x...', h: 'x.o.x.o.x.o.x.o.' },
  popB:     { k: 'x.....x.x.x.....', s: '....x.......x..g', h: 'x.o.x.o.x.o.x...', o: '..............o.' },
  half:     { k: 'x.........x.....', s: '........x.......', h: 'o.g.o.g.o.g.o.g.' },
  boom:     { k: 'x......x..x.....', s: '....x.......x...', h: 'x.o.x.o.x.o.x.og' },
  boomB:    { k: 'x......x..x..x..', s: '....x..g....x..g', h: 'x.oox.o.x.oox.o.' },
  lazy:     { k: 'x......o.x......', r: '....x.......x...', h: 'o.g.o.g.o.g.o.g.' },
  brush:    { b: 'o.g.o.g.o.g.o.g.', k: 'o.......g.......', r: '........o.......' },
  shk:      { z: 'o.g.o.g.o.g.o.g.', k: 'o.......o.......' },
  four:     { k: 'o...o...o...o...', c: '....o.......o...', h: '..o...o...o...o.', z: 'gggggggggggggggg' },
  fourLite: { k: 'o...o...o...o...', h: '..g...g...g...g.', z: 'g.g.g.g.g.g.g.g.' },
  waltz:    { k: 'o...........', b: 'o.g.o.g.o.g.', r: '....g...g...' },
};
const FILL_S = '....x.....g.x.gx'; // snare pickup in the bar before a chorus/bridge

export const TRACKS = [
  { // bright, breezy pop-soul: Rhodes, fingerpicked/strummed guitar, flute hook
    name: 'Slayter Sunrise', mood: 'upbeat', bpm: 108, key: 'F', scale: 'major', swing: 0.55, swingGrid: 8,
    prog: { A: 'Fmaj7 Dm9 Bbmaj7 C7sus', B: 'Bbmaj9 C6 Am7 Dm7*2 C*2', C: 'Gm9 Am7 Bbmaj7 C7sus' },
    form: [['intro', 4], ['verse', 8], ['chorus', 8], ['verse', 8], ['chorus', 8], ['bridge', 8], ['verse', 8], ['chorus', 8], ['chorus', 8], ['outro', 4]],
    parts: [
      { role: 'chords', inst: 'rhodes', center: 62, rootless: true, pat: { intro: 'w', verse: 'x-----x---x-----', chorus: 'x---x-x---x-x---', bridge: 'x-------x-------', outro: 'w' } },
      { role: 'chords', inst: 'guitar', center: 57, pan: 0.3, ring: 1, gain: 0.8, pat: { verse: '0.1.2.1.3.1.2.1.', chorus: 'D...D.U...U.D.U.', bridge: '0...2...1...3...' } },
      { role: 'bass', inst: 'bass', center: 41, pat: { verse: 'R-----R-..R-F---', chorus: 'R---R-O-R---F-A-', bridge: 'R-------R-----A-', outro: 'R---------------' } },
      { role: 'drums', pat: { verse: DR.pop, chorus: DR.popB, bridge: DR.half } },
      { role: 'lead', inst: 'flute', center: 74, density: 'medium', lead: { verse: 'A', chorus: 'B' }, from: { verse: 2 } },
    ],
  },
  { // shimmering piano arpeggios over a pad, four-on-the-floor shaker groove, celesta hook
    name: 'Memorial Mall', mood: 'upbeat', bpm: 116, key: 'A', scale: 'major',
    prog: { A: 'Aadd9 F#m7 Dmaj9 Esus4*2 E*2', B: 'Dmaj7 E6 C#m7 F#m9', C: 'Bm7 C#m7 Dmaj7 E7sus' },
    form: [['intro', 4], ['verse', 8], ['chorus', 8], ['verse', 8], ['chorus', 8], ['bridge', 8], ['verse', 8], ['chorus', 8], ['chorus', 8], ['outro', 4]],
    parts: [
      { role: 'chords', inst: 'piano', center: 67, pat: { intro: '0-1-2-3-4-3-2-1-', verse: '0-1-2-3-4-3-2-1-', chorus: '0-2-1-3-2-4-3-5-', bridge: '0---2---1---3---', outro: ['0-1-2-3-4-3-2-1-', '0-1-2-3-4-------'] } },
      { role: 'chords', inst: 'pad', center: 60, gain: 0.8, pat: { verse: 'w', chorus: 'w', bridge: 'w', outro: 'w' } },
      { role: 'bass', inst: 'bass', center: 40, pat: { verse: 'R-..R-..R-..R-..', chorus: 'R-R-R-R-R-R-O-R-', bridge: 'R-------R-------', outro: 'R---------------' } },
      { role: 'drums', pat: { verse: DR.shk, chorus: DR.four, bridge: DR.shk } },
      { role: 'lead', inst: 'bell', center: 79, density: 'medium', lead: { chorus: 'B', bridge: 'C' } },
    ],
  },
  { // dusty boom-bap: swung 16ths, Rhodes, vinyl crackle, plucked guitar melody
    name: 'CoRec Groove', mood: 'upbeat', bpm: 100, key: 'G', scale: 'major', swing: 0.6, swingGrid: 16, vinyl: true, wobble: 5,
    prog: { A: 'Cmaj9 Bm7 Am9 D9', B: 'Em9 Cmaj7 Am7 D7sus*2 D9*2' },
    form: [['intro', 4], ['verse', 8], ['verse', 8], ['chorus', 8], ['break', 4], ['verse', 8], ['chorus', 8], ['verse', 8], ['chorus', 8], ['outro', 4]],
    parts: [
      { role: 'chords', inst: 'rhodes', center: 63, rootless: true, pat: { intro: 'w', verse: 'x-----.x--x-----', chorus: 'x---.x---x-x----', break: 'w', outro: 'w' } },
      { role: 'bass', inst: 'bass', center: 40, pat: { verse: 'R--.R-.OR---F-A-', chorus: 'R--.R-.OR--.R-A-', outro: 'R---------------' } },
      { role: 'drums', pat: { verse: DR.boom, chorus: DR.boomB, break: { h: DR.boom.h } } },
      { role: 'lead', inst: 'guitar', center: 67, density: 'medium', lead: { verse: 'A', chorus: 'B' }, from: { verse: 2 } },
    ],
  },
  { // slow lo-fi stroll in D dorian: lazy rim-shot beat, wobbly Rhodes, sparse flute
    name: 'Long Walk to Class', mood: 'melancholy', bpm: 76, key: 'D', scale: 'dorian', swing: 0.62, swingGrid: 16, vinyl: true, wobble: 7,
    prog: { A: 'Dm9 G13 Cmaj7 Am7', B: 'Bbmaj7 Am7 Gm9 A7sus' },
    form: [['intro', 4], ['verse', 8], ['chorus', 8], ['verse', 8], ['break', 4], ['chorus', 8], ['verse', 8], ['outro', 4]],
    parts: [
      { role: 'chords', inst: 'rhodes', center: 62, rootless: true, pat: { intro: 'w', verse: 'x-------..x-----', chorus: 'x-----x-------x-', break: 'w', outro: 'w' } },
      { role: 'chords', inst: 'pad', center: 57, gain: 0.6, pat: { chorus: 'w', break: 'w', outro: 'w' } },
      { role: 'bass', inst: 'bass', center: 38, pat: { verse: 'R-------..R--A--', chorus: 'R-------R-----A-', outro: 'R---------------' } },
      { role: 'drums', pat: { verse: DR.lazy, chorus: DR.lazy } },
      { role: 'lead', inst: 'flute', center: 72, density: 'sparse', lead: { verse: 'A', chorus: 'B' }, from: { verse: 2 } },
    ],
  },
  { // no drums: felt piano and a soft pad, the sound of a quiet snowy evening
    name: 'Snow on the Engineering Mall', mood: 'melancholy', bpm: 66, key: 'E', scale: 'aeolian', level: 1.35,
    prog: { A: 'Em9 Cmaj7 Gadd9 Dsus2', B: 'Am9 Em7 Cmaj7 B7sus' },
    form: [['intro', 4], ['verse', 8], ['chorus', 8], ['break', 4], ['verse', 8], ['chorus', 8], ['outro', 6]],
    parts: [
      { role: 'chords', inst: 'piano', center: 64, pat: { intro: '0---2---1---3---', verse: '0---2---1---3---', chorus: '0-2-4-3-1-3-2---', break: '0-------2-------', outro: ['0---2---1---3---', '0---------------'] } },
      { role: 'chords', inst: 'pad', center: 59, pat: { intro: 'w', verse: 'w', chorus: 'w', break: 'w', outro: 'w' } },
      { role: 'bass', inst: 'bass', center: 36, gain: 0.7, pat: { verse: 'R---------------', chorus: 'R---------------' }, from: { verse: 2 } },
      { role: 'lead', inst: 'piano', center: 76, density: 'sparse', lead: { verse: 'A', chorus: 'B' }, from: { verse: 2 } },
    ],
  },
  { // late-night study hall: deep pad, slow Rhodes, sub bass, brushes, crackle, a distant celesta
    name: 'Late Night at WALC', mood: 'melancholy', bpm: 70, key: 'C', scale: 'aeolian', swing: 0.6, swingGrid: 16, vinyl: true, wobble: 6,
    prog: { A: 'Cm9 Abmaj7 Ebmaj7 Bb6', B: 'Fm9 Cm7 Abmaj7 G7sus' },
    form: [['intro', 4], ['verse', 8], ['chorus', 8], ['verse', 8], ['break', 4], ['chorus', 8], ['chorus', 8], ['outro', 4]],
    parts: [
      { role: 'chords', inst: 'pad', center: 58, pat: { intro: 'w', verse: 'w', chorus: 'w', break: 'w', outro: 'w' } },
      { role: 'chords', inst: 'rhodes', center: 63, rootless: true, pat: { verse: 'x-------x-------', chorus: 'x-----x-----x---', break: 'x---------------' } },
      { role: 'bass', inst: 'bass', center: 36, pat: { verse: 'R---------------', chorus: 'R-------R---F---', outro: 'R---------------' } },
      { role: 'drums', pat: { verse: DR.brush, chorus: DR.brush } },
      { role: 'lead', inst: 'bell', center: 79, density: 'sparse', lead: { chorus: 'B' } },
    ],
  },
  { // bittersweet 3/4 waltz by the river: fingerpicked guitar, pad, brushes, flute
    name: 'Wabash Evening', mood: 'melancholy', bpm: 84, meter: 3, key: 'Ab', scale: 'major', swing: 0.56, swingGrid: 8,
    prog: { A: 'Dbmaj7 Abmaj7 Fm9 Eb7sus', B: 'Bbm7 Cm7 Dbmaj7 Ebadd9' },
    form: [['intro', 4], ['verse', 8], ['chorus', 8], ['verse', 8], ['chorus', 8], ['break', 8], ['verse', 8], ['chorus', 8], ['outro', 8]],
    parts: [
      { role: 'chords', inst: 'guitar', center: 57, ring: 2, pan: -0.2, pat: { intro: 'B...2.1.3.1.', verse: 'B...2.1.3.1.', chorus: 'B.2.1.3.4.3.', break: 'B.......2...', outro: ['B...2.1.3.1.', 'B...........'] } },
      { role: 'chords', inst: 'pad', center: 60, gain: 0.7, pat: { chorus: 'w', break: 'w', outro: 'w' } },
      { role: 'bass', inst: 'bass', center: 40, pat: { verse: 'R-------F---', chorus: 'R-------O---', break: 'R-----------' } },
      { role: 'drums', pat: { verse: DR.waltz, chorus: DR.waltz } },
      { role: 'lead', inst: 'flute', center: 75, density: 'sparse', lead: { verse: 'A', chorus: 'B' }, from: { verse: 2 } },
    ],
  },
  { // light disco-funk: offbeat Rhodes stabs, octave bass, soft four-on-the-floor, guitar + celesta hooks
    name: 'Friday at the Union', mood: 'upbeat', bpm: 120, key: 'Bb', scale: 'major', swing: 0.53, swingGrid: 16, level: 0.9,
    prog: { A: 'Ebmaj7 Dm7 Cm7 F7sus*2 F9*2', B: 'Gm7 Ebmaj9 Bb69 F7sus' },
    form: [['intro', 4], ['verse', 8], ['chorus', 8], ['verse', 8], ['chorus', 8], ['break', 8], ['verse', 8], ['chorus', 8], ['chorus', 8], ['outro', 4]],
    parts: [
      { role: 'chords', inst: 'rhodes', center: 64, rootless: true, pat: { intro: 'w', verse: '..x...x...x...x.', chorus: '..x-..x-..x-.xx-', break: 'x-------x-------', outro: 'w' } },
      { role: 'chords', inst: 'pad', center: 60, gain: 0.5, pat: { chorus: 'w', break: 'w' } },
      { role: 'bass', inst: 'bass', center: 41, pat: { verse: 'R-.OR-.OR-.OR-.O', chorus: 'R-.OR-.OR-.OR-AO', break: 'R-------R-------', outro: 'R---------------' } },
      { role: 'drums', pat: { verse: DR.fourLite, chorus: DR.four, break: DR.shk } },
      { role: 'lead', inst: 'guitar', center: 70, density: 'medium', lead: { verse: 'A' }, from: { verse: 2 } },
      { role: 'lead', inst: 'bell', center: 79, density: 'medium', lead: { chorus: 'B' } },
    ],
  },
];

// melody rhythm cells (one bar); 'x' = note start, '-' = hold, '.' = rest
const CELLS = {
  4: {
    sparse: ['x-------x-------', 'x-----------x---', '....x-------x---', 'x-------....x---', '..x---------x---', 'x---x-----------'],
    medium: ['x-x---x-x-------', 'x---x-x---x-----', '..x-x---x---x---', 'x--x--x-x-------', 'x-x-x-------x---', '....x-x-x---x---', 'x---x---x-x-x---'],
    busy: ['x-xxx-x-x-x-x---', 'x-x-x-x-xx-x----', '..xxx-x-x-x-x-x-', 'xx-x-xx-x---x-x-'],
    cad: ['x---------------', 'x-------........', 'x-x-x-----------', '....x-----------'],
  },
  3: {
    sparse: ['x-------x---', 'x-----x-----', '....x-------', 'x-----------', '..x-----x---'],
    medium: ['x---x-x-x---', 'x-x-x-----x-', '..x-x---x---', 'x-----x-x-x-'],
    busy: ['x-xxx-x-x-x-', 'xx-x-xx-x---'],
    cad: ['x-----------', 'x---x-------'],
  },
};
const SECPROG = { intro: 'A', verse: 'A', chorus: 'B', bridge: 'C', break: 'A', outro: 'A' };
const SECVEL = { intro: 0.8, verse: 0.9, chorus: 1, bridge: 0.9, break: 0.78, outro: 0.8 };
const DRUMKIND = { k: 'kick', s: 'snare', r: 'rim', h: 'hat', o: 'ohat', z: 'shaker', c: 'clap', b: 'brush' };
const DRUMPAN = { h: 0.22, o: 0.22, z: -0.25, b: -0.1, r: 0.12 };
// instrument channels: voice id, shared channel filter, reverb send
const CHAN = {
  rhodes: { v: 0, f: ['lowpass', 3200, 0.5], rev: 0.35 },
  piano: { v: 1, f: ['lowpass', 4200, 0.5], rev: 0.42 },
  pad: { v: 2, f: ['lowpass', 1100, 0.6], rev: 0.65 },
  guitar: { v: 3, f: ['lowpass', 4500, 0.5], rev: 0.35 },
  bass: { v: 4, f: ['lowpass', 700, 0.6], rev: 0.04 },
  flute: { v: 5, f: ['lowpass', 3800, 0.5], rev: 0.5 },
  bell: { v: 6, f: ['lowpass', 6500, 0.5], rev: 0.6 },
  kick: { v: 7, f: ['lowpass', 2200, 0.5], rev: 0.03 },
  snare: { v: 8, f: ['bandpass', 1700, 0.55], rev: 0.18 },
  rim: { v: 9, f: ['bandpass', 1300, 1.2], rev: 0.25 },
  hat: { v: 10, f: ['highpass', 7000, 0.5], rev: 0.08 },
  ohat: { v: 11, f: ['highpass', 6000, 0.5], rev: 0.15 },
  shaker: { v: 12, f: ['bandpass', 6200, 1.1], rev: 0.1 },
  clap: { v: 13, f: ['bandpass', 1400, 0.8], rev: 0.3 },
  brush: { v: 14, f: ['bandpass', 3200, 0.6], rev: 0.15 },
};
const XFADE = 6;     // seconds of crossfade between tracks
const LOOKAHEAD = 0.8; // seconds of notes scheduled ahead on the AudioContext clock

function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function parseChord(tok, meter) {
  const m = /^([A-G][#b]?)([^*]*)(?:\*(\d+))?$/.exec(tok);
  const root = PC[m[1]], ivs = QUAL[m[2]] || QUAL[''];
  let mask = 0;
  for (const x of ivs) mask |= 1 << ((root + x) % 12);
  return { root, ivs, beats: m[3] ? +m[3] : meter, mask };
}
// pick the inversion/octave closest to the register centre with the smallest movement from the previous chord
function voiceChord(cd, center, prev, rootless, maxN = 5) {
  let iv = cd.ivs;
  if (rootless && iv.length >= 4) iv = iv.slice(1);
  if (iv.length > maxN) iv = iv.filter((x) => x !== 7);
  if (iv.length > maxN) iv = iv.slice(0, maxN);
  const n = iv.length;
  let best = null, bestS = Infinity;
  for (let o = -2; o <= 2; o++) {
    const base = cd.root + 12 * (Math.round((center - 6 - cd.root) / 12) + o);
    for (let k = 0; k < n; k++) {
      const notes = iv.map((x, j) => base + x + (j < k ? 12 : 0)).sort((a, b) => a - b);
      let s = Math.abs(notes.reduce((a, b) => a + b, 0) / n - center);
      if (prev) for (const x of notes) { let md = 99; for (const y of prev) md = Math.min(md, Math.abs(x - y)); s += md * 0.35; }
      if (notes[0] < center - 14 || notes[n - 1] > center + 16) s += 50;
      if (s < bestS) { bestS = s; best = notes; }
    }
  }
  return best;
}
function makeMotif(rng, density, meter) {
  const L = CELLS[meter === 3 ? 3 : 4], pick = (a) => a[Math.floor(rng() * a.length)];
  const steps = [-2, -1, -1, 1, 1, 2, 0, 3, -3, 1, -1];
  const cont = () => { const c = [0]; for (let i = 1; i < 10; i++) c.push(pick(steps)); return c; };
  return {
    r1: pick(L[density] || L.medium), r2: pick(density === 'busy' ? L.medium : L.sparse), cad: [pick(L.cad), pick(L.cad)],
    c1: cont(), c2: cont(), start: pick([0, 2, 4]), lift: pick([1, 2, -1]), answer: pick([2, -1, 3]),
  };
}

// Turn a track spec into a time-sorted event list (times/durations in beats). All allocation happens here, once
// per track; the scheduler then only walks typed arrays.
function compose(spec, rng) {
  const meter = spec.meter || 4, SPB = meter * 4, spbSec = 60 / spec.bpm;
  const scale = SCALES[spec.scale] || SCALES.major, key = PC[spec.key];
  const sw = spec.swing || 0.5, grid8 = spec.swingGrid === 8;
  const stepBeat = (s) => {
    const b = Math.floor(s / 4), r = s & 3;
    return grid8 ? b + (r === 0 ? 0 : r === 1 ? sw / 2 : r === 2 ? sw : sw + (1 - sw) / 2) : b + (r >> 1) * 0.5 + (r & 1 ? sw * 0.5 : 0);
  };
  const accent = (s) => (s === 0 ? 1 : s % 4 === 0 ? 0.88 : s % 2 === 0 ? 0.78 : 0.7);
  const jit = (sec) => ((rng() - 0.5) * 2 * sec) / spbSec;
  const hv = () => 1 + (rng() - 0.5) * 0.12;
  const progs = {};
  for (const k in spec.prog) progs[k] = spec.prog[k].trim().split(/\s+/).map((t) => parseChord(t, meter));
  const chans = [], ks = new Set(), secs = [], occ = {};
  const T = [], C = [], M = [], D = [], V = [];
  const push = (beat, c, m, d, v) => {
    T.push(Math.max(0, beat)); C.push(c); M.push(Math.max(0, Math.min(127, m))); D.push(d); V.push(Math.max(0.05, Math.min(1, v)));
    if (chans[c].kind === 'guitar') ks.add(m);
  };
  const parts = spec.parts.map((p) => ({ p, ch: p.role === 'drums' ? -1 : chans.push({ kind: p.inst, gain: p.gain ?? 1, pan: p.pan ?? 0 }) - 1, dch: {}, vo: {}, motifs: {} }));
  const voicings = (prog, p) => {
    const out = [];
    let prev = null;
    for (let pass = 0; pass < 2; pass++) prog.forEach((cd, i) => { prev = voiceChord(cd, p.center ?? 60, prev, p.rootless); if (pass === 1 || !out[i]) out[i] = prev; });
    return out;
  };
  const bassReg = (pc, center) => center - 5 + ((((pc - (center - 5)) % 12) + 12) % 12);

  let bar0 = 0;
  spec.form.forEach(([name, bars], si) => {
    const k = (occ[name] = (occ[name] || 0) + 1);
    const next = spec.form[si + 1]?.[0];
    const pn0 = spec.secProg?.[name] || SECPROG[name] || 'A';
    const pn = progs[pn0] ? pn0 : pn0 === 'C' && progs.B ? 'B' : 'A';
    const prog = progs[pn];
    const nS = bars * SPB, chordAt = new Uint8Array(nS), chordStart = new Uint8Array(nS);
    for (let s = 0, ci = 0; s < nS; ci = (ci + 1) % prog.length) {
      const len = Math.max(1, Math.round(prog[ci].beats * 4));
      chordStart[s] = 1;
      for (let j = 0; j < len && s < nS; j++) chordAt[s++] = ci;
    }
    secs.push({ name, beat: bar0 * meter });
    const sv = SECVEL[name] ?? 0.9;
    for (const st of parts) {
      const p = st.p;
      if (p.from && p.from[name] && k < p.from[name]) continue;
      // ---- lead melody: motif + variation, phrased in 4-bar groups
      if (p.role === 'lead') {
        const mname = p.lead?.[name];
        if (!mname) continue;
        const mot = st.motifs[mname] || (st.motifs[mname] = makeMotif(rng, p.density || 'medium', meter));
        const L = CELLS[meter === 3 ? 3 : 4];
        const center = p.center ?? 72, kb = key + 12 * Math.floor((center - key) / 12);
        const d2m = (d) => kb + 12 * Math.floor(d / 7) + scale[((d % 7) + 7) % 7];
        const fit = (d, cd, strong) => {
          const avoid = ((cd.mask << 1) | (cd.mask >> 11)) & 0xfff; // a semitone above a chord tone clashes
          const ok = (x) => { const pc = ((d2m(x) % 12) + 12) % 12; return (cd.mask >> pc) & 1 || (!strong && !((avoid >> pc) & 1)); };
          if (ok(d)) return d;
          for (let r = 1; r < 4; r++) { if (ok(d - r)) return d - r; if (ok(d + r)) return d + r; }
          return d;
        };
        let dc = 0; // scale degree nearest the register centre; the melody lives in about [centre - 7, centre + 9]
        for (let x = 0; x <= 7; x++) if (Math.abs(d2m(x) - center) < Math.abs(d2m(dc) - center)) dc = x;
        const base = dc - 2;
        let deg = base + mot.start;
        for (let b = 0; b < bars; b++) {
          const ph = b % 8, q = b % 4;
          const cell = q === 3 ? (b === bars - 1 ? L.cad[0] : mot.cad[(b >> 2) & 1]) : q === 1 ? mot.r2 : mot.r1;
          const cont = q === 1 ? mot.c2 : mot.c1;
          if (q === 0 || q === 2) deg = base + mot.start + (ph >= 4 ? mot.answer : 0) + (q === 2 ? mot.lift : 0);
          let ni = 0;
          for (let s = 0; s < SPB; s++) {
            if (cell[s] !== 'x') continue;
            let len = 1;
            while (s + len < SPB && cell[s + len] === '-') len++;
            let d = ni === 0 ? deg : deg + cont[ni % cont.length];
            if (k > 1 && rng() < 0.18) d += rng() < 0.5 ? -1 : 1;           // small variations on repeats
            if (k > 1 && ni > 0 && rng() < 0.1) { ni++; continue; }         // ...and the odd breath
            d = Math.max(dc - 4, Math.min(dc + 5, d));
            const S = b * SPB + s, cd = prog[chordAt[S]];
            const strong = s % 4 === 0 || len >= 4 || q === 3;
            if (b === bars - 1 && q === 3) { // section cadence: land on the chord root
              let best = d;
              for (let r = 0; r < 7; r++) { if (((d2m(d - r) % 12) + 12) % 12 === cd.root) { best = d - r; break; } if (((d2m(d + r) % 12) + 12) % 12 === cd.root) { best = d + r; break; } }
              d = best;
            } else d = fit(d, cd, strong);
            deg = d;
            const dur = (stepBeat(s + len) - stepBeat(s)) * 0.92;
            push((bar0 + b) * meter + stepBeat(s) + jit(0.01), st.ch, d2m(d), dur, sv * (ni === 0 ? 0.9 : 0.75) * hv());
            ni++;
          }
        }
        continue;
      }
      const pat = p.pat?.[name];
      if (!pat) continue;
      // ---- drums
      if (p.role === 'drums') {
        for (let b = 0; b < bars; b++) {
          const o = Array.isArray(pat) ? pat[b % pat.length] : pat;
          const fill = meter === 4 && bars >= 4 && b === bars - 1 && (next === 'chorus' || next === 'bridge') && o.s;
          for (const vk in o) {
            const str = fill && vk === 's' ? FILL_S : o[vk];
            const ci = st.dch[vk] ?? (st.dch[vk] = chans.push({ kind: DRUMKIND[vk], gain: p.gain ?? 1, pan: DRUMPAN[vk] || 0 }) - 1);
            for (let s = 0; s < SPB; s++) {
              const c = str[s], vel = c === 'x' ? 1 : c === 'o' ? 0.65 : c === 'g' ? 0.35 : 0;
              if (vel) push((bar0 + b) * meter + stepBeat(s) + jit(0.003), ci, 0, 0.25, vel * (0.75 + 0.25 * sv) * hv());
            }
          }
        }
        continue;
      }
      // ---- chords & bass
      const vo = st.vo[pn] || (st.vo[pn] = voicings(prog, p));
      if (pat === 'w') { // sustain every chord for its full length
        for (let S = 0; S < nS; S++) {
          if (!chordStart[S]) continue;
          let L = 1;
          while (S + L < nS && !chordStart[S + L]) L++;
          const beat = bar0 * meter + S / 4;
          for (const m of vo[chordAt[S]]) push(beat + jit(0.012), st.ch, m, L / 4, sv * 0.85 * hv());
        }
        continue;
      }
      for (let b = 0; b < bars; b++) {
        const str = Array.isArray(pat) ? pat[b % pat.length] : pat;
        for (let s = 0; s < SPB; s++) {
          const chr = str[s];
          if (!chr || chr === '.' || chr === '-') continue;
          let len = 1;
          while (s + len < SPB && str[s + len] === '-') len++;
          const S = b * SPB + s, ci = chordAt[S], cd = prog[ci], v = vo[ci], n = v.length;
          const beat = (bar0 + b) * meter + stepBeat(s);
          let dur = stepBeat(s + len) - stepBeat(s);
          if (p.ring) dur = Math.max(dur, p.ring);
          const vel = sv * accent(s) * hv();
          if (p.role === 'bass') {
            const br = bassReg(cd.root, p.center ?? 40);
            let m = br;
            if (chr === 'O') m = br + 12;
            else if (chr === 'F') m = br + 7;
            else if (chr === 'T') m = br + cd.ivs[1];
            else if (chr === 'L') m = br - 5 >= 28 ? br - 5 : br + 7;
            else if (chr === 'A') {
              const nci = S + len < nS ? chordAt[S + len] : (ci + 1) % prog.length;
              const nb = bassReg(prog[nci].root, p.center ?? 40);
              m = nb + (rng() < 0.6 ? -1 : 2);
            }
            push(beat + jit(0.005), st.ch, m, dur * 0.9, vel);
          } else if (chr === 'x') {
            for (let j = 0; j < n; j++) push(beat + jit(0.006) + (j * 0.004) / spbSec, st.ch, v[j], dur * 0.95, vel);
          } else if (chr === 'D') {
            for (let j = 0; j < n; j++) push(beat + (j * 0.014) / spbSec, st.ch, v[j], Math.max(dur, 1), vel * (1 - j * 0.05));
          } else if (chr === 'U') {
            for (let j = 0; j < Math.min(4, n); j++) push(beat + (j * 0.012) / spbSec, st.ch, v[n - 1 - j], Math.max(dur, 0.75), vel * 0.65);
          } else if (chr === 'B') {
            let m = cd.root + 12 * Math.floor((v[0] - 1 - cd.root) / 12);
            if (m < 40) m += 12;
            push(beat + jit(0.006), st.ch, m, dur, vel);
          } else if (chr >= '0' && chr <= '9') {
            const i = chr.charCodeAt(0) - 48;
            push(beat + jit(0.006), st.ch, v[i % n] + 12 * Math.floor(i / n), dur * 0.95, vel * 0.9);
          }
        }
      }
    }
    bar0 += bars;
  });

  const n = T.length, order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  order.sort((a, b) => T[a] - T[b]);
  const t = new Float64Array(n), c = new Uint8Array(n), m = new Uint8Array(n), d = new Float32Array(n), v = new Float32Array(n);
  for (let i = 0; i < n; i++) { const j = order[i]; t[i] = T[j]; c[i] = C[j]; m[i] = M[j]; d[i] = D[j]; v[i] = V[j]; }
  return { n, t, c, m, d, v, chans, secs, ks, beats: bar0 * meter };
}

export class Audio {
  constructor(settings) {
    this.settings = settings;
    this.ac = null;
    this.night = 0;
    this.musicOn = false;
    // playlist state
    this._tracks = [];        // live tracks (2 while crossfading)
    this._cur = null;         // the track currently playing / fading in
    this._hist = [];          // recently played track indices (no immediate repeats)
    this._forced = null;      // track index requested while music was paused
    this._pausedAt = null;    // AudioContext time music scheduling was paused (muted / tab hidden)
    this._gloom = 0;          // 0..1 from night + weather: biases the shuffle toward melancholy tracks
    this._gloomSet = -1;
    this._w = new Float32Array(TRACKS.length);
    this._ks = new Map();     // Karplus-Strong guitar buffers by MIDI note
    this._sched = 0;
    this._tickFn = () => this._musicTick();
    this._birdT = 4;
    this._trainT = 90 + Math.random() * 120;
    this._uiLast = {};
    // UI sounds come in as window events from the menu/HUD
    addEventListener('ui:sfx', (e) => this.ui(e.detail?.name));
    // unlock on the very first gesture so the menu has sound/music too
    const unlock = () => { this.unlock(); removeEventListener('pointerdown', unlock, true); removeEventListener('keydown', unlock, true); };
    addEventListener('pointerdown', unlock, true);
    addEventListener('keydown', unlock, true);
    // console/debug hook: __music.next(), __music.play('walc'), __music.now(), __music.seek(150), __music.tracks
    try {
      window.__music = {
        next: () => this.nextTrack(),
        play: (x) => this.playTrack(x),
        seek: (sec) => this._seek(sec),
        now: () => this.musicInfo(),
        audio: this,
        tracks: TRACKS.map((t, i) => `${i}: ${t.name} - ${t.mood}, ${t.bpm} bpm, ${t.key} ${t.scale}${t.meter === 3 ? ', 3/4' : ''}`),
      };
    } catch { /* no window */ }
  }

  unlock() {
    if (this.ac) { if (this.ac.state !== 'running') this.ac.resume(); this._musicWake(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ac = (this.ac = new AC());
    // buses: sfx & music -> master -> compressor -> out
    this.comp = ac.createDynamicsCompressor();
    this.comp.threshold.value = -18; this.comp.ratio.value = 3;
    this.comp.connect(ac.destination);
    this.master = ac.createGain(); this.master.gain.value = 1; this.master.connect(this.comp);
    this.sfx = ac.createGain(); this.sfx.gain.value = this.settings.get('volume') ?? 0.6; this.sfx.connect(this.master);
    // music bus: tracks -> mIn (+ music reverb) -> tone tilt -> gentle glue compressor -> music volume -> hidden-tab duck -> master
    this.music = ac.createGain(); this.music.gain.value = 0;
    this.mDuck = ac.createGain(); this.mDuck.gain.value = document.hidden ? 0 : 1;
    this.music.connect(this.mDuck); this.mDuck.connect(this.master);
    this.mComp = ac.createDynamicsCompressor();
    this.mComp.threshold.value = -22; this.mComp.knee.value = 14; this.mComp.ratio.value = 2.5;
    this.mComp.attack.value = 0.03; this.mComp.release.value = 0.35;
    this.mComp.connect(this.music);
    this.mTone = ac.createBiquadFilter(); this.mTone.type = 'highshelf'; this.mTone.frequency.value = 3200; this.mTone.gain.value = 0;
    this.mTone.connect(this.mComp);
    this.mIn = ac.createGain(); this.mIn.connect(this.mTone);
    this.settings.onChange((k, v) => {
      if (k === 'volume') this.sfx.gain.setTargetAtTime(v, ac.currentTime, 0.05);
      if (k === 'music') { this.music.gain.setTargetAtTime(v * 0.55, ac.currentTime, 0.3); this._musicWake(); }
    });
    document.addEventListener('visibilitychange', () => {
      this.mDuck.gain.setTargetAtTime(document.hidden ? 0 : 1, ac.currentTime, document.hidden ? 0.08 : 0.4);
      this._musicWake();
    });
    ac.onstatechange = () => this._musicWake();
    // reverb (generated impulse) shared by music + bells
    this.reverb = ac.createConvolver();
    this.reverb.buffer = this._impulse(3.8, 2.6);
    this.revSend = ac.createGain(); this.revSend.gain.value = 0.9;
    this.revSend.connect(this.reverb); this.reverb.connect(this.master);
    // music's own reverb sits inside the music bus so the music volume/mute also controls the tails
    this.mRev = ac.createConvolver(); this.mRev.buffer = this._impulse(3.2, 3.0);
    const mRevLp = ac.createBiquadFilter(); mRevLp.type = 'lowpass'; mRevLp.frequency.value = 5000;
    this.mRev.connect(mRevLp); mRevLp.connect(this.mTone);
    // a few single-cycle waveforms for the synth voices (one oscillator per partial set instead of one per partial)
    const pw = (amps) => { const im = new Float32Array(amps.length + 1); amps.forEach((a, i) => { im[i + 1] = a; }); return ac.createPeriodicWave(new Float32Array(amps.length + 1), im); };
    this._pwPiano = pw([1, 0.45, 0.22, 0.12, 0.06, 0.035, 0.02]);
    this._pwBright = pw([0, 0.3, 0.25, 0.2, 0.15, 0.12, 0.1, 0.07, 0.05]);
    this._pwBass = pw([1, 0.32, 0.1, 0.04]);
    this._pwFlute = pw([1, 0.18, 0.06, 0.02]);
    // noise buffers
    const len = ac.sampleRate * 2;
    const brown = ac.createBuffer(1, len, ac.sampleRate), bd = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; bd[i] = last * 3.5; }
    const white = ac.createBuffer(1, len, ac.sampleRate), wd = white.getChannelData(0);
    for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1;
    this.brown = brown; this.white = white;
    this.wind = this._bed(brown, 'lowpass', 380, 0);
    this.rain = this._bed(white, 'lowpass', 2600, 0);
    this.water = this._bed(white, 'bandpass', 1200, 0, 0.7);
    // gadget beds: jetpack roar (two layers), wind rush at speed, skateboard roll
    this.jetLow = this._bed(brown, 'lowpass', 260, 0, 0.7);
    this.jetHiss = this._bed(white, 'bandpass', 2200, 0, 0.6);
    this.rush = this._bed(white, 'bandpass', 800, 0, 0.4);
    this.roll = this._bed(brown, 'bandpass', 320, 0, 1.2);
    // music fades in
    this.musicOn = true;
    this.music.gain.setValueAtTime(0, ac.currentTime);
    this.music.gain.linearRampToValueAtTime((this.settings.get('music') ?? 0.35) * 0.55, ac.currentTime + 6);
    this._musicWake();
  }

  _impulse(seconds, decay) {
    const ac = this.ac, n = Math.floor(ac.sampleRate * seconds);
    const b = ac.createBuffer(2, n, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
    }
    return b;
  }

  _bed(buffer, type, freq, gain, q = 0.5) {
    const ac = this.ac, src = ac.createBufferSource(); src.buffer = buffer; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain(); g.gain.value = gain;
    src.connect(f).connect(g).connect(this.sfx); src.start(0, Math.random() * 1.5);
    return g;
  }

  // ------------------------------------------------------------------ music: playlist player
  // A setInterval wakes us every 100 ms, but every note is placed on the AudioContext clock up to LOOKAHEAD
  // seconds ahead, so timer jitter never reaches the music. When the music is muted, the tab is hidden or the
  // context is suspended, the timer is cleared and nothing is scheduled at all.
  _musicActive() {
    return !!this.ac && this.musicOn && this.ac.state === 'running' && !document.hidden && (this.settings.get('music') ?? 0.35) > 0.001;
  }
  _musicWake() {
    if (!this.ac || this._sched) return;
    this._sched = setInterval(this._tickFn, 100);
    this._musicTick();
  }
  _musicTick() {
    if (!this._musicActive()) {
      this._musicPause();
      clearInterval(this._sched); this._sched = 0;
      return;
    }
    const now = this.ac.currentTime;
    if (this._pausedAt !== null) this._musicResume(now);
    const horizon = now + LOOKAHEAD;
    if (!this._cur) this._cur = this._startTrack(this._pickNext(), now + 0.3, 0.05);
    if (horizon >= this._cur.end - XFADE) this._crossTo(this._pickNext(), Math.max(now + 0.05, this._cur.end - XFADE), XFADE);
    for (let i = this._tracks.length - 1; i >= 0; i--) {
      const tr = this._tracks[i];
      this._run(tr, now, horizon);
      if (tr !== this._cur && now > tr.stopAt + 4) this._killTrack(tr);
    }
  }
  _musicPause() {
    if (this._pausedAt !== null || !this.ac) return;
    const now = this.ac.currentTime;
    this._pausedAt = now;
    // settle any crossfade so resuming only has to shift one track in time
    for (const tr of this._tracks.slice()) if (tr !== this._cur) this._killTrack(tr);
  }
  _musicResume(now) {
    const shift = now + 0.15 - this._pausedAt;
    this._pausedAt = null;
    const tr = this._cur;
    if (!tr) return;
    if (now > tr.end) { this._killTrack(tr); this._cur = null; return; }
    tr.start += shift; tr.end += shift;
    const lvl = tr.spec.level ?? 1;
    for (const g of [tr.fade.gain, tr.wet.gain]) { g.cancelScheduledValues(now); g.setValueAtTime(lvl, now); }
  }
  _run(tr, now, horizon) {
    const s = tr.song, spb = tr.spb;
    let i = tr.idx;
    while (i < s.n) {
      const t = tr.start + s.t[i] * spb;
      if (t >= horizon) break;
      if (t > tr.stopAt) { i = s.n; break; }
      if (t >= now - 0.02) this._note(tr, tr.chans[s.c[i]], t, s.m[i], s.d[i] * spb, s.v[i]);
      i++;
    }
    tr.idx = i;
  }
  _pickNext() {
    if (this._forced !== null) { const f = this._forced; this._forced = null; return f; }
    const N = TRACKS.length, g = this._gloom, hist = this._hist, w = this._w;
    const last = hist.length ? hist[hist.length - 1] : -1, lastMood = last >= 0 ? TRACKS[last].mood : null;
    const recent = hist.slice(-Math.min(3, N - 2));
    let tot = 0;
    for (let i = 0; i < N; i++) {
      const mel = TRACKS[i].mood === 'melancholy';
      let x = recent.includes(i) ? 0 : 0.5 + 1.4 * (mel ? g : 1 - g);
      if (x && lastMood && TRACKS[i].mood !== lastMood) x += 0.45; // keep the mood moving now and then
      w[i] = x; tot += x;
    }
    let r = Math.random() * tot;
    for (let i = 0; i < N; i++) { r -= w[i]; if (r <= 0 && w[i] > 0) return i; }
    return (last + 1) % N;
  }
  _startTrack(i, T, fadeIn) {
    const ac = this.ac, spec = TRACKS[i];
    const song = compose(spec, mulberry32((Math.random() * 4294967296) >>> 0));
    for (const m of song.ks) this._ksBuf(m);
    const spb = 60 / spec.bpm;
    const tr = { i, spec, song, spb, idx: 0, start: T, end: T + song.beats * spb + 1.5, stopAt: Infinity, chans: null, oscs: [], wob: spec.wobble || 0 };
    tr.fade = ac.createGain(); tr.wet = ac.createGain();
    const lvl = spec.level ?? 1;
    for (const g of [tr.fade.gain, tr.wet.gain]) { g.setValueAtTime(0, ac.currentTime); g.setValueAtTime(0, T); g.linearRampToValueAtTime(lvl, T + fadeIn); }
    tr.fade.connect(this.mIn); tr.wet.connect(this.mRev);
    tr.chans = song.chans.map((c) => this._chan(tr, c));
    if (spec.vinyl) {
      const src = ac.createBufferSource(); src.buffer = this._crackleBuf(); src.loop = true;
      const g = ac.createGain(); g.gain.value = 0.06;
      src.connect(g); g.connect(tr.fade); src.start(T, Math.random() * 3);
      tr.oscs.push(src);
    }
    this._tracks.push(tr);
    this._hist.push(i); if (this._hist.length > 6) this._hist.shift();
    return tr;
  }
  _crossTo(i, T, xf) {
    const old = this._cur;
    if (old) {
      for (const g of [old.fade.gain, old.wet.gain]) {
        if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(T); else { g.cancelScheduledValues(T); g.setValueAtTime(g.value, T); }
        g.linearRampToValueAtTime(0, T + xf);
      }
      old.stopAt = T + xf;
    }
    this._cur = this._startTrack(i, T, xf);
  }
  _killTrack(tr) {
    for (const o of tr.oscs) { try { o.stop(); } catch { /* already stopped */ } }
    tr.fade.disconnect(); tr.wet.disconnect();
    const k = this._tracks.indexOf(tr);
    if (k >= 0) this._tracks.splice(k, 1);
    if (this._cur === tr) this._cur = null;
  }
  // one channel per instrument part: in -> shared filter -> (pan) -> track fade (+ reverb send)
  _chan(tr, c) {
    const ac = this.ac, P = CHAN[c.kind] || CHAN.pad;
    const inp = ac.createGain(); inp.gain.value = c.gain;
    const f = ac.createBiquadFilter(); f.type = P.f[0]; f.frequency.value = P.f[1]; f.Q.value = P.f[2];
    inp.connect(f);
    let out = f;
    if (c.pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = c.pan; f.connect(p); out = p; }
    out.connect(tr.fade);
    const send = ac.createGain(); send.gain.value = P.rev; out.connect(send); send.connect(tr.wet);
    if (c.kind === 'rhodes') { // gentle amplitude tremolo
      const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 4.3; lg.gain.value = c.gain * 0.16;
      l.connect(lg); lg.connect(inp.gain); l.start(); tr.oscs.push(l);
    } else if (c.kind === 'pad') { // slow filter drift
      const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 0.07 + Math.random() * 0.04; lg.gain.value = 380;
      l.connect(lg); lg.connect(f.frequency); l.start(); tr.oscs.push(l);
    }
    return { v: P.v, in: inp };
  }
  // tape-style wow for the lo-fi tracks: a per-note pitch offset that drifts slowly with time (no per-note LFO)
  _wobble(tr, t) { return tr.wob ? tr.wob * (Math.sin(t * 2.3) + 0.5 * Math.sin(t * 0.41)) : 0; }

  // hot path: create only the nodes the voice needs, no JS objects/closures per note
  _note(tr, c, t, m, d, v) {
    switch (c.v) {
      case 0: this._vRhodes(c, t, m, d, v, tr); break;
      case 1: this._vPiano(c, t, m, d, v, tr); break;
      case 2: this._vPad(c, t, m, d, v, tr); break;
      case 3: this._vGuitar(c, t, m, d, v, tr); break;
      case 4: this._vBass(c, t, m, d, v); break;
      case 5: this._vFlute(c, t, m, d, v, tr); break;
      case 6: this._vBell(c, t, m, d, v); break;
      case 7: this._vKick(c, t, v); break;
      case 8: this._vNoise(c, t, 0.12 * v, 0.002, 0.16); break;   // snare
      case 9: this._vRim(c, t, v); break;
      case 10: this._vNoise(c, t, 0.045 * v, 0.001, 0.045); break; // closed hat
      case 11: this._vNoise(c, t, 0.032 * v, 0.002, 0.32); break;  // open hat
      case 12: this._vNoise(c, t, 0.035 * v, 0.012, 0.08); break;  // shaker
      case 13: this._vClap(c, t, v); break;
      case 14: this._vNoise(c, t, 0.03 * v, 0.02, 0.17); break;    // brush swish
      default: break;
    }
  }
  _vRhodes(c, t, m, d, v, tr) { // 2-op FM electric piano
    const ac = this.ac, f = FREQ[m], car = ac.createOscillator(), mod = ac.createOscillator(), mg = ac.createGain(), env = ac.createGain();
    const det = this._wobble(tr, t);
    car.frequency.value = f; mod.frequency.value = f; car.detune.value = det; mod.detune.value = det;
    mg.gain.setValueAtTime(f * (0.5 + 1.3 * v) * (m > 74 ? 0.6 : 1), t); mg.gain.setTargetAtTime(f * 0.12, t, 0.2);
    mod.connect(mg); mg.connect(car.frequency);
    const a = 0.075 * v, decay = Math.max(0.5, Math.min(2.2, 1.2 + (64 - m) * 0.04));
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(a, t + 0.005); env.gain.setTargetAtTime(a * 0.25, t + 0.005, decay);
    env.gain.setTargetAtTime(0, t + d, 0.09);
    car.connect(env); env.connect(c.in);
    const end = t + d + 0.5; car.start(t); mod.start(t); car.stop(end); mod.stop(end);
  }
  _vPiano(c, t, m, d, v, tr) { // body + quickly fading bright hammer layer
    const ac = this.ac, f = FREQ[m], o1 = ac.createOscillator(), o2 = ac.createOscillator(), e1 = ac.createGain(), e2 = ac.createGain();
    const det = this._wobble(tr, t);
    o1.setPeriodicWave(this._pwPiano); o2.setPeriodicWave(this._pwBright);
    o1.frequency.value = f; o2.frequency.value = f; o1.detune.value = det; o2.detune.value = det + 3;
    const a = 0.07 * v, tc = Math.max(0.35, Math.min(2, 1.4 - (m - 60) * 0.035));
    e1.gain.setValueAtTime(0, t); e1.gain.linearRampToValueAtTime(a, t + 0.004); e1.gain.setTargetAtTime(0, t + 0.004, tc);
    e1.gain.setTargetAtTime(0, t + d, 0.12);
    e2.gain.setValueAtTime(0, t); e2.gain.linearRampToValueAtTime(a * 0.5, t + 0.003); e2.gain.setTargetAtTime(0, t + 0.003, 0.09);
    o1.connect(e1); o2.connect(e2); e1.connect(c.in); e2.connect(c.in);
    const end = Math.min(t + d + 0.6, t + tc * 5); o1.start(t); o2.start(t); o1.stop(end); o2.stop(Math.min(end, t + 0.6));
  }
  _vPad(c, t, m, d, v, tr) { // two detuned saws into the channel's drifting low-pass, slow swell
    const ac = this.ac, f = FREQ[m], o1 = ac.createOscillator(), o2 = ac.createOscillator(), env = ac.createGain();
    const det = this._wobble(tr, t);
    o1.type = 'sawtooth'; o2.type = 'sawtooth'; o1.frequency.value = f; o2.frequency.value = f; o1.detune.value = det - 8; o2.detune.value = det + 8;
    const a = 0.02 * v, att = Math.min(1.4, d * 0.35);
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(a, t + att); env.gain.setTargetAtTime(0, t + d, 0.6);
    o1.connect(env); o2.connect(env); env.connect(c.in);
    const end = t + d + 3; o1.start(t); o2.start(t); o1.stop(end); o2.stop(end);
  }
  _vGuitar(c, t, m, d, v, tr) { // Karplus-Strong plucked string (buffer cached per note)
    const ks = this._ks.get(m) || this._ksBuf(m);
    const ac = this.ac, src = ac.createBufferSource(), env = ac.createGain();
    src.buffer = ks.buf; src.playbackRate.value = ks.rate; src.detune.value = this._wobble(tr, t);
    env.gain.setValueAtTime(0.2 * v, t); env.gain.setTargetAtTime(0, t + d, 0.1);
    src.connect(env); env.connect(c.in);
    src.start(t); src.stop(Math.min(t + d + 0.6, t + ks.buf.duration / ks.rate));
  }
  _vBass(c, t, m, d, v) {
    const ac = this.ac, o = ac.createOscillator(), env = ac.createGain();
    o.setPeriodicWave(this._pwBass); o.frequency.value = FREQ[m];
    const a = 0.2 * v;
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(a, t + 0.012); env.gain.setTargetAtTime(a * 0.65, t + 0.012, 0.5);
    env.gain.setTargetAtTime(0, t + d, 0.05);
    o.connect(env); env.connect(c.in);
    o.start(t); o.stop(t + d + 0.35);
  }
  _vFlute(c, t, m, d, v, tr) { // soft breathy lead with delayed vibrato
    const ac = this.ac, o = ac.createOscillator(), env = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
    o.setPeriodicWave(this._pwFlute); o.frequency.value = FREQ[m]; o.detune.value = this._wobble(tr, t);
    lfo.frequency.value = 5.2; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(d > 0.4 ? 11 : 4, t + Math.min(0.5, d));
    lfo.connect(lg); lg.connect(o.detune);
    const a = 0.06 * v;
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(a, t + 0.06); env.gain.linearRampToValueAtTime(a * 0.85, t + Math.max(0.07, d));
    env.gain.setTargetAtTime(0, t + Math.max(0.07, d), 0.08);
    o.connect(env); env.connect(c.in);
    const end = t + d + 0.5; o.start(t); lfo.start(t); o.stop(end); lfo.stop(end);
  }
  _vBell(c, t, m, d, v) { // celesta-ish FM bell
    const ac = this.ac, f = FREQ[m], car = ac.createOscillator(), mod = ac.createOscillator(), mg = ac.createGain(), env = ac.createGain();
    car.frequency.value = f; mod.frequency.value = f * 4;
    mg.gain.setValueAtTime(f * 1.1, t); mg.gain.setTargetAtTime(0, t, 0.15);
    mod.connect(mg); mg.connect(car.frequency);
    const a = 0.05 * v;
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(a, t + 0.003); env.gain.setTargetAtTime(0, t + 0.003, 0.45 + Math.min(0.5, d * 0.3));
    car.connect(env); env.connect(c.in);
    const end = t + 2.8; car.start(t); mod.start(t); car.stop(end); mod.stop(t + 1);
  }
  _vKick(c, t, v) { // soft, round lo-fi kick
    const ac = this.ac, o = ac.createOscillator(), env = ac.createGain();
    o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.12);
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.4 * v, t + 0.004); env.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(env); env.connect(c.in);
    o.start(t); o.stop(t + 0.4);
  }
  _vRim(c, t, v) { // cross-stick click
    const ac = this.ac, o = ac.createOscillator(), env = ac.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(1050, t); o.frequency.exponentialRampToValueAtTime(820, t + 0.04);
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.09 * v, t + 0.002); env.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(env); env.connect(c.in);
    o.start(t); o.stop(t + 0.06);
    this._vNoise(c, t, 0.04 * v, 0.001, 0.025);
  }
  _vNoise(c, t, a, att, dec) { // filtered-noise drum voice; the channel filter shapes the colour
    const ac = this.ac, src = ac.createBufferSource(), env = ac.createGain();
    src.buffer = this.white;
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(a, t + att); env.gain.exponentialRampToValueAtTime(0.0001, t + att + dec);
    src.connect(env); env.connect(c.in);
    src.start(t, Math.random() * 1.5); src.stop(t + att + dec + 0.02);
  }
  _vClap(c, t, v) { // three quick bursts then a short tail, all on one envelope
    const ac = this.ac, src = ac.createBufferSource(), env = ac.createGain(), a = 0.09 * v, g = env.gain;
    src.buffer = this.white;
    g.setValueAtTime(0.0001, t);
    for (let k = 0; k < 3; k++) { const s = t + k * 0.011; g.setValueAtTime(a, s); g.exponentialRampToValueAtTime(a * 0.15, s + 0.009); }
    g.setValueAtTime(a * 0.8, t + 0.033); g.exponentialRampToValueAtTime(0.0001, t + 0.2);
    src.connect(env); env.connect(c.in);
    src.start(t, Math.random() * 1.5); src.stop(t + 0.22);
  }
  // Karplus-Strong pluck rendered once per pitch: a soft noise burst circulating through an averaging delay line
  _ksBuf(m) {
    let e = this._ks.get(m);
    if (e) return e;
    const ac = this.ac, sr = ac.sampleRate, f = FREQ[m], N = Math.max(2, Math.round(sr / f));
    const len = Math.floor(sr * 1.8), buf = ac.createBuffer(1, len, sr), d = buf.getChannelData(0);
    let lp = 0, mean = 0;
    for (let i = 0; i < N; i++) { lp += 0.55 * (Math.random() * 2 - 1 - lp); d[i] = lp; mean += lp; }
    mean /= N;
    for (let i = 0; i < N; i++) d[i] -= mean;
    const damp = 0.9965;
    d[N] = damp * 0.5 * d[0];
    for (let i = N + 1; i < len; i++) d[i] = damp * 0.5 * (d[i - N] + d[i - N - 1]);
    let pk = 0;
    for (let i = 0; i < Math.min(len, N * 6); i++) pk = Math.max(pk, Math.abs(d[i]));
    const k = pk > 0 ? 0.6 / pk : 1;
    for (let i = 0; i < len; i++) d[i] *= k;
    e = { buf, rate: (f * (N + 0.5)) / sr };
    this._ks.set(m, e);
    return e;
  }
  // vinyl crackle loop for the lo-fi tracks: sparse pops over a faint hiss
  _crackleBuf() {
    if (this._crackle) return this._crackle;
    const ac = this.ac, sr = ac.sampleRate, len = sr * 3, b = ac.createBuffer(1, len, sr), d = b.getChannelData(0);
    let lp = 0, pop = 0;
    for (let i = 0; i < len; i++) {
      lp += 0.08 * (Math.random() * 2 - 1 - lp);
      if (Math.random() < 0.00035) pop = (Math.random() < 0.5 ? -1 : 1) * (0.15 + Math.random() * 0.45);
      d[i] = lp * 0.05 + pop; pop *= 0.82;
    }
    return (this._crackle = b);
  }

  // ------------------------------------------------------------------ music: public API
  /** Crossfade to another track (index, or a random pick). Returns the track name. */
  nextTrack(i) {
    if (!this.ac) return null;
    const idx = Number.isInteger(i) && i >= 0 && i < TRACKS.length ? i : this._pickNext();
    if (!this._musicActive() || !this._cur) { // paused/muted: switch when the music comes back
      for (const tr of this._tracks.slice()) this._killTrack(tr);
      this._forced = idx;
      return TRACKS[idx].name;
    }
    for (const tr of this._tracks.slice()) if (tr !== this._cur) this._killTrack(tr);
    this._crossTo(idx, this.ac.currentTime + 0.08, 3);
    this._musicTick();
    return TRACKS[idx].name;
  }
  /** Play a track by index or (partial, case-insensitive) name. */
  playTrack(x) {
    const q = String(x).toLowerCase();
    const i = typeof x === 'number' ? x : TRACKS.findIndex((t) => t.name.toLowerCase().includes(q));
    return i >= 0 && i < TRACKS.length ? this.nextTrack(i) : null;
  }
  /** What's playing: { name, mood, bpm, key, section, position, length } or null. */
  musicInfo() {
    const tr = this._cur;
    if (!tr || !this.ac) return null;
    const pos = Math.max(0, (this._pausedAt ?? this.ac.currentTime) - tr.start), beat = pos / tr.spb;
    let section = tr.song.secs[0].name;
    for (const s of tr.song.secs) if (s.beat <= beat) section = s.name;
    const sp = tr.spec;
    return { name: sp.name, mood: sp.mood, bpm: sp.bpm, key: `${sp.key} ${sp.scale}`, section, position: +pos.toFixed(1), length: +(tr.end - tr.start).toFixed(1), crossfading: this._tracks.length > 1 };
  }
  // debug: jump to `sec` seconds into the current track (e.g. near the end to hear the crossfade)
  _seek(sec) {
    const tr = this._cur;
    if (!tr || !this.ac || this._tracks.length > 1) return null;
    const now = this.ac.currentTime;
    tr.start = now + 0.1 - sec; tr.end = tr.start + tr.song.beats * tr.spb + 1.5;
    const b = (sec - 0.1) / tr.spb, s = tr.song;
    let i = 0;
    while (i < s.n && s.t[i] < b) i++;
    tr.idx = i;
    return this.musicInfo();
  }

  // ------------------------------------------------------------------ generic one-shots
  _noise(t, { dur = 0.1, gain = 0.1, type = 'bandpass', f0 = 1500, f1 = null, q = 1, bus = null, buffer = null } = {}) {
    const ac = this.ac, src = ac.createBufferSource(); src.buffer = buffer || this.white;
    const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + Math.min(0.01, dur * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(bus || this.sfx); src.start(t, Math.random()); src.stop(t + dur + 0.02);
  }
  _tone(t, f, { dur = 0.15, gain = 0.1, type = 'sine', f1 = null, bus = null, rev = false } = {}) {
    const ac = this.ac, o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus || this.sfx); if (rev) g.connect(this.revSend); o.start(t); o.stop(t + dur + 0.02);
  }

  ui(name) {
    if (!this.ac || this.ac.state !== 'running') return;
    const now = this.ac.currentTime;
    const minGap = { hover: 0.08, flap: 0.05 }[name] ?? 0.03;
    if (now - (this._uiLast[name] || 0) < minGap) return;
    this._uiLast[name] = now;
    switch (name) {
      case 'flap': // split-flap clatter: a short burst of tiny clicks
        for (let i = 0; i < 9; i++) this._noise(now + i * 0.028 + Math.random() * 0.01, { dur: 0.018, gain: 0.05, f0: 2400 + Math.random() * 1500, q: 3 });
        break;
      case 'hover': this._tone(now, 1900, { dur: 0.04, gain: 0.025, type: 'triangle' }); break;
      case 'click':
        this._noise(now, { dur: 0.05, gain: 0.12, f0: 1800, q: 2 });
        this._tone(now, 660, { dur: 0.12, gain: 0.05, type: 'triangle', f1: 880 });
        break;
      case 'toggle': this._noise(now, { dur: 0.03, gain: 0.08, f0: 3000, q: 4 }); break;
      case 'open': this._noise(now, { dur: 0.28, gain: 0.06, f0: 400, f1: 2400, q: 0.8 }); break;
      case 'close': this._noise(now, { dur: 0.24, gain: 0.05, f0: 2200, f1: 400, q: 0.8 }); break;
      case 'map':
        for (let i = 0; i < 5; i++) this._noise(now + i * 0.035, { dur: 0.09, gain: 0.04, f0: 3500 + Math.random() * 2000, type: 'highpass' });
        break;
      default: break;
    }
  }

  // ------------------------------------------------------------------ gameplay sounds
  setBeds(wind, rain) {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    this.wind.gain.setTargetAtTime(wind, t, 1.5);
    this.rain.gain.setTargetAtTime(rain, t, 1.5);
  }
  setGadgetSound(jet, rush, roll) {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    this.jetLow.gain.setTargetAtTime(jet * 0.9, t, jet > 0 ? 0.05 : 0.25);
    this.jetHiss.gain.setTargetAtTime(jet * 0.08, t, jet > 0 ? 0.05 : 0.2);
    this.rush.gain.setTargetAtTime(rush * 0.11, t, 0.3);
    this.roll.gain.setTargetAtTime(roll * 0.35, t, 0.1);
  }
  deploy() { if (this.ac) { const t = this.ac.currentTime; this._noise(t, { dur: 0.45, gain: 0.09, f0: 300, f1: 1800, q: 0.6 }); for (let i = 0; i < 4; i++) this._noise(t + 0.05 + i * 0.06, { dur: 0.06, gain: 0.05, f0: 900, q: 2 }); } }
  stow() { if (this.ac) this._noise(this.ac.currentTime, { dur: 0.3, gain: 0.06, f0: 1600, f1: 300, q: 0.6 }); }
  updraft() { if (this.ac) { const t = this.ac.currentTime; this._noise(t, { dur: 1.1, gain: 0.12, f0: 200, f1: 2600, q: 0.5 }); this._tone(t, 220, { dur: 0.9, gain: 0.04, f1: 660, type: 'triangle', rev: true }); } }
  select() { if (this.ac) { const t = this.ac.currentTime; this._tone(t, 880, { dur: 0.08, gain: 0.05, type: 'triangle' }); this._tone(t + 0.06, 1320, { dur: 0.12, gain: 0.04, type: 'triangle' }); } }
  shutter() { if (this.ac) { const t = this.ac.currentTime; this._noise(t, { dur: 0.04, gain: 0.15, f0: 3000, q: 1 }); this._noise(t + 0.07, { dur: 0.05, gain: 0.12, f0: 2200, q: 1 }); } }
  thunder(gain = 0.6) {
    if (!this.ac) return;
    const ac = this.ac, t = ac.currentTime;
    // initial crack (close strikes) + long rolling rumble
    if (gain > 0.6) this._noise(t, { dur: 0.35, gain: 0.35 * gain, f0: 2400, f1: 300, q: 0.5 });
    for (let i = 0; i < 4; i++) {
      const st = t + 0.05 + i * (0.35 + Math.random() * 0.5), dur = 1.6 + Math.random() * 2.2;
      const src = ac.createBufferSource(); src.buffer = this.brown; src.playbackRate.value = 0.5 + Math.random() * 0.3;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(260 + Math.random() * 200, st); lp.frequency.exponentialRampToValueAtTime(70, st + dur);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, st); g.gain.linearRampToValueAtTime(gain * (0.9 - i * 0.15), st + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, st + dur);
      src.connect(lp).connect(g); g.connect(this.sfx); g.connect(this.revSend);
      src.start(st, Math.random()); src.stop(st + dur + 0.1);
    }
  }
  setWater(level) { if (this.ac) this.water.gain.setTargetAtTime(level, this.ac.currentTime, 0.4); }

  bell(gain = 0.5, when = 0) {
    if (!this.ac || gain < 0.005) return;
    const ac = this.ac, t = ac.currentTime + when, f0 = 196; // G3
    const partials = [[0.5, 0.6, 9], [1, 1, 6], [1.19, 0.45, 4], [1.5, 0.35, 3.5], [2, 0.5, 3], [2.5, 0.22, 2.2], [3, 0.2, 1.6], [4.2, 0.12, 1.1], [5.4, 0.06, 0.8]];
    const out = ac.createGain(); out.gain.value = gain; out.connect(this.sfx); out.connect(this.revSend);
    for (const [r, a, dec] of partials) {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f0 * r * (1 + (Math.random() - 0.5) * 0.002);
      const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g).connect(out); o.start(t); o.stop(t + dec + 0.1);
    }
  }

  // Footstep: a heel strike then a softer toe roll, textured by surface.
  // surface: 'concrete' | 'brick' | 'asphalt' | 'grass' | 'snow' | 'wet' | 'wood' | 'stone'; run = 0..1; foot 'L'|'R'
  step(gain = 0.1, surface = 'concrete', run = 0, foot = 'L') {
    if (!this.ac || this.ac.state !== 'running') return;
    const t = this.ac.currentTime + 0.005, r = Math.random, side = foot === 'R' ? 1.04 : 0.97;
    const g = gain * (0.85 + r() * 0.3), toe = 0.07 - run * 0.035;   // running: heel and toe almost together
    const thud = (at, k, f = 140) => this._noise(at, { dur: 0.07 + run * 0.03, gain: g * k, f0: f * side, type: 'lowpass', q: 0.9, buffer: this.brown });
    switch (surface) {
      case 'grass':
        thud(t, 0.9, 110);
        for (let i = 0; i < 5; i++) this._noise(t + i * 0.022 + r() * 0.012, { dur: 0.05 + r() * 0.04, gain: g * (0.32 - i * 0.04), f0: 3200 + r() * 2600, type: 'highpass', q: 0.4 });
        this._noise(t + toe, { dur: 0.09, gain: g * 0.18, f0: 4200, type: 'highpass', q: 0.4 });
        break;
      case 'snow':
        thud(t, 0.8, 120);
        for (let i = 0; i < 9; i++) this._noise(t + i * 0.017 + r() * 0.01, { dur: 0.02 + r() * 0.02, gain: g * (0.55 - i * 0.04), f0: 1400 + r() * 2600, q: 2.2 });
        break;
      case 'wet':
        thud(t, 0.7, 150);
        this._noise(t, { dur: 0.13, gain: g * 0.55, f0: 2600 * side, f1: 900, q: 0.9 });
        for (let i = 0; i < 3; i++) this._tone(t + 0.02 + r() * 0.08, 900 + r() * 900, { dur: 0.05, gain: g * 0.08, f1: 1900 + r() * 900, type: 'sine' });
        break;
      case 'wood':
        thud(t, 1.1, 200);
        this._tone(t, 150 * side, { dur: 0.09, gain: g * 0.35, f1: 120, type: 'triangle' });
        this._noise(t, { dur: 0.04, gain: g * 0.5, f0: 1300, q: 1.4 });
        this._noise(t + toe, { dur: 0.035, gain: g * 0.3, f0: 1100, q: 1.4 });
        break;
      default: { // hard surfaces
        const c = surface === 'asphalt' ? 1500 : surface === 'brick' ? 1900 : surface === 'stone' ? 2500 : 2200;
        const grit = surface === 'asphalt' ? 0.3 : surface === 'brick' ? 0.2 : 0.12;
        thud(t, 0.9);
        this._noise(t, { dur: 0.035, gain: g * 0.85, f0: c * side * (0.92 + r() * 0.16), q: 1.6 });          // heel click
        this._noise(t + 0.004, { dur: 0.08, gain: g * grit, f0: 5200, type: 'highpass', q: 0.5 });           // grit / scuff
        this._noise(t + toe, { dur: 0.03, gain: g * 0.42, f0: c * 1.25 * side, q: 1.8 });                     // toe
        if (run > 0.5) this._noise(t + toe + 0.02, { dur: 0.07, gain: g * 0.15, f0: 6000, type: 'highpass' }); // sole slide
      }
    }
  }
  // Car horn (two detuned square tones through a band-pass), gain by distance
  horn(gain = 0.08, long = false) {
    if (!this.ac || this.ac.state !== 'running' || gain < 0.004) return;
    const ac = this.ac, t = ac.currentTime, dur = long ? 0.55 : 0.22;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.9;
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.015);
    g.gain.setValueAtTime(gain, t + dur - 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    bp.connect(g).connect(this.sfx);
    for (const f of [392, 494]) { const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.01); o.connect(bp); o.start(t); o.stop(t + dur + 0.02); }
  }
  // Vehicle engine bed: rpm 0..1, throttle 0..1 (0,0 = silent)
  setEngine(rpm = 0, throttle = 0, on = false) {
    if (!this.ac) return;
    const ac = this.ac, t = ac.currentTime;
    if (!this._eng) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 40;
      const o2 = ac.createOscillator(); o2.type = 'square'; o2.frequency.value = 20;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300; lp.Q.value = 2;
      const g2 = ac.createGain(); g2.gain.value = 0.35;
      const g = ac.createGain(); g.gain.value = 0;
      o.connect(lp); o2.connect(g2).connect(lp); lp.connect(g).connect(this.sfx);
      o.start(); o2.start();
      this._eng = { o, o2, lp, g, rumble: this._bed(this.brown, 'lowpass', 180, 0, 0.8) };
    }
    const e = this._eng, f = 34 + rpm * 95;
    e.o.frequency.setTargetAtTime(f, t, 0.08);
    e.o2.frequency.setTargetAtTime(f * 0.5, t, 0.08);
    e.lp.frequency.setTargetAtTime(220 + rpm * 700 + throttle * 600, t, 0.08);
    e.g.gain.setTargetAtTime(on ? 0.05 + throttle * 0.06 + rpm * 0.03 : 0, t, on ? 0.08 : 0.3);
    e.rumble.gain.setTargetAtTime(on ? 0.12 + rpm * 0.25 : 0, t, 0.15);
  }
  jump() { if (this.ac) this._noise(this.ac.currentTime, { dur: 0.22, gain: 0.05, f0: 600, f1: 1800, q: 0.7 }); }
  land(strength = 1) {
    if (!this.ac) return;
    const t = this.ac.currentTime, s = Math.min(1, strength);
    this._noise(t, { dur: 0.14, gain: 0.08 + 0.12 * s, f0: 180, type: 'lowpass', buffer: this.brown });
    this._noise(t, { dur: 0.07, gain: 0.05 * s, f0: 1400, q: 1 });
  }
  chime() {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    [784, 988, 1175, 1568, 1976].forEach((f, i) => this._tone(t + i * 0.075, f, { dur: 0.9, gain: 0.07, type: 'triangle', rev: true }));
    this._tone(t + 0.4, 392, { dur: 1.4, gain: 0.05, type: 'sine', rev: true });
  }
  // locomotive bell: bright bronze clang, a few strokes
  trainBell() {
    if (!this.ac) return;
    const ac = this.ac;
    for (let k = 0; k < 3; k++) {
      const t = ac.currentTime + k * 0.42;
      const out = ac.createGain(); out.gain.value = 0.16; out.connect(this.sfx); out.connect(this.revSend);
      for (const [r, a, dec] of [[1, 1, 1.6], [2.0, 0.5, 1.0], [2.76, 0.35, 0.7], [5.4, 0.15, 0.35]]) {
        const o = ac.createOscillator(); o.frequency.value = 660 * r;
        const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
        o.connect(g).connect(out); o.start(t); o.stop(t + dec + 0.05);
      }
    }
  }
  trainDoor(open = true) {
    if (!this.ac) return;
    const t = this.ac.currentTime;
    this._noise(t, { dur: 0.12, gain: 0.16, f0: 160, type: 'lowpass', buffer: this.brown });
    this._noise(t + 0.01, { dur: 0.05, gain: 0.08, f0: 1700, q: 2 });
    if (open) this._noise(t + 0.25, { dur: 0.5, gain: 0.07, f0: 120, f1: 300, type: 'lowpass', buffer: this.brown }); // engine catches
  }
  whistle() {
    if (!this.ac) return;
    const ac = this.ac, t = ac.currentTime;
    for (const f of [440, 554, 659]) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
      const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 0.08); g.gain.setValueAtTime(0.06, t + 1.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      o.connect(lp).connect(g).connect(this.sfx); g.connect(this.revSend); o.start(t); o.stop(t + 1.7);
    }
  }
  _bird(t) {
    // a short trill of 2–5 chirps with downward/upward sweeps
    const base = 2600 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 4), up = Math.random() < 0.5;
    for (let i = 0; i < n; i++) this._tone(t + i * (0.09 + Math.random() * 0.04), base * (1 + i * 0.03), { dur: 0.07, gain: 0.018, f1: base * (up ? 1.35 : 0.7) });
  }
  _trainHorn(t, gain) {
    // distant freight horn: two long chords through heavy low-pass + reverb
    const ac = this.ac;
    for (const [start, dur] of [[0, 1.6], [2.0, 0.7], [3.0, 2.2]]) {
      for (const f of [311, 370, 466]) {
        const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * 0.5;
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
        const g = ac.createGain(); const s = t + start;
        g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(gain, s + 0.15); g.gain.setValueAtTime(gain, s + dur - 0.2); g.gain.linearRampToValueAtTime(0, s + dur);
        o.connect(lp).connect(g); g.connect(this.revSend); g.connect(this.sfx); o.start(s); o.stop(s + dur + 0.05);
      }
    }
  }

  // called every frame from the game loop
  update(dt, env) {
    if (!this.ac || this.ac.state !== 'running') return;
    this.night = env.night;
    // night and grey weather lean the playlist toward the melancholy tracks and soften the music's top end
    const w = env.weather;
    const wet = w === 'storm' ? 0.85 : w === 'rain' ? 0.8 : w === 'snow' ? 0.55 : w === 'fog' ? 0.4 : w === 'cloudy' ? 0.2 : 0;
    this._gloom = Math.max(env.night || 0, wet);
    if (Math.abs(this._gloom - this._gloomSet) > 0.03) { this._gloomSet = this._gloom; this.mTone.gain.setTargetAtTime(-4 * this._gloom, this.ac.currentTime, 2); }
    const outdoorsDay = env.night < 0.4 && env.weather !== 'rain' && env.weather !== 'snow';
    this._birdT -= dt;
    if (this._birdT <= 0) {
      this._birdT = 2 + Math.random() * 6;
      if (outdoorsDay) this._bird(this.ac.currentTime + Math.random() * 0.3);
    }
    this._trainT -= dt;
    if (this._trainT <= 0) { this._trainT = 150 + Math.random() * 240; this._trainHorn(this.ac.currentTime, 0.012); }
  }
}
