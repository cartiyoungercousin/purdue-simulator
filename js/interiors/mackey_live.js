// Mackey Arena game-night director: turns the simulated game (mackey_game.js) into the arena experience.
//  * crowd: excitement per side, standing / jumping / booing / free-throw distraction / chant claps (mackey_fans.js
//    uniforms), the Paint Crew bouncing on the beat of the chants and the band
//  * sound: maps every game event onto the arena mix (mackey_audio.js): court sounds, whistles, horn, PA, roars,
//    groans, boos, chants ("DE-FENSE", "LET'S GO BOILERS", "BOILER UP", "AIR BALL"), pep band songs in timeouts
//  * boards: centre-hung videoboard (live, replays of big plays as flashes, DEFENSE / MAKE SOME NOISE / fan cam),
//    shot clocks above the backboards, baseline and scorer's-table LED boards, the ribbon board with the score
//  * feel: camera shake / bounce when the bleachers move (strongest in the student sections)
//  * outside: the game keeps running (simulation only) while you are near the building and you hear it muffled
//    through the walls; before the interior has ever been built, a synthetic crowd stands in for it.
import { drawVideoboard, drawLedBoard, drawRibbon, drawShotClock, GOLD } from './mackey_tex.js';
import { createArenaAudio } from './mackey_audio.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
let AUDIO = null, LIVE = null, OUTSIDE = false;
const audioFor = (ctx) => (AUDIO = AUDIO || createArenaAudio(ctx));

// --------------------------------------------------------------------------------------------- outside the building
export function registerOutside(ctx, origin) {
  if (OUTSIDE || !ctx.onUpdate) return;
  OUTSIDE = true;
  const au = audioFor(ctx);
  let fakeT = 8, fakeExc = 0.3;
  ctx.onUpdate((dt) => {
    if ((ctx.interiors || window.__interiors)?.current === 'mackey') return; // the interior drives everything
    const c = ctx.camera?.position; if (!c) return;
    const lx = c.x - origin[0], lz = c.z - origin[1], d = Math.hypot(lx, lz);
    // keep the game going while anyone could notice (and a little beyond, so it is mid-play when you walk in)
    if (LIVE && d < 400) LIVE.game.update(Math.min(dt, 0.1), false);
    const lev = clamp(1 - (d - 50) / 75, 0, 1);
    if (lev <= 0) { au.update(dt, 'off', 0, null, null, 260); return; }
    let mix;
    if (LIVE) { LIVE.tick(dt, false); mix = LIVE.mixFor(false); }
    else { // stand-in crowd until the interior is built
      fakeT -= dt; fakeExc += (0.3 - fakeExc) * Math.min(1, dt * 0.4);
      if (fakeT < 0) {
        fakeT = 9 + Math.random() * 22; const big = Math.random();
        fakeExc = 0.7 + big * 0.3; au.sfx.roar(0.5 + big * 0.5, 1.4);
        if (big > 0.8) au.sfx.horn('shot'); else if (big < 0.25) au.startChant('defense', 4, 0.8);
      }
      mix = { murmur: 0.45, cheer: 0.05 + fakeExc * fakeExc * 0.4, cheerBright: fakeExc * 0.5, applause: 0.04, rumble: 0.1 + fakeExc * 0.25, boo: 0 };
    }
    const rx = Math.cos(ctx.player?.yaw ?? 0), rz = -Math.sin(ctx.player?.yaw ?? 0);
    au.update(dt, 'outside', 0.55 * lev * lev, { x: lx, y: c.y, z: lz, rx, rz }, mix, 260 + 900 * lev * lev);
  });
}

// --------------------------------------------------------------------------------------------- inside
/** parts: { game, crowd, vbTex, ledTex, ribbonTex, shotTex } */
export function createLive(ctx, K, parts) {
  const { game, crowd } = parts;
  const S = game.S, U = crowd.U;
  const au = audioFor(ctx), sfx = au.sfx;
  const exc = { home: 0.35, away: 0.15, spike: 0 };
  const lv = { stand: 0, jump: 0, boo: 0, ft: 0, chant: 0, applause: 0, rumble: 0, roarT: 0, quiet: 0 };
  const vb = { mode: 'live', modeT: 0, flash: 0, msg: '', sub: '', frame: 0, t: 0 };
  const led = { msg: null, t: 0, phase: 0, dirty: true, pt: 0 };
  let ribbonT = 0, ribbonMsg = null, ribbonMsgT = 0, shotKey = '', chantCool = 6, cadCool = 20, ftHome = false, tod = 0, shake = 0, bob = 0, bobT = 0;
  const vbCtx = parts.vbTex.image.getContext('2d'), ledCtx = parts.ledTex.image.getContext('2d');
  const ribCtx = parts.ribbonTex.image.getContext('2d'), shotCtx = parts.shotTex?.image.getContext('2d');
  const inside = () => (ctx.interiors || window.__interiors)?.current === 'mackey';

  const flash = (msg, sec = 2.6, sub = '') => { vb.flash = sec; vb.msg = msg; vb.sub = sub; };
  const ledMsg = (m, sec = 4) => { led.msg = m; led.t = sec; led.dirty = true; };
  const ribbon = (m, sec = 6) => { ribbonMsg = m; ribbonMsgT = sec; ribbonT = 0; };
  const roar = (k, hold = 1.6) => { sfx.roar(k, hold); exc.spike = Math.max(exc.spike, k); lv.roarT = hold; };
  const kick = (k) => { shake = Math.max(shake, k); };
  const bandFree = () => !au.bandPlaying;

  function onEvent(type, d) {
    const home = d.team === 0;
    switch (type) {
      case 'bounce': sfx.bounce(d.x, d.z, d.v); break;
      case 'squeak': sfx.squeak(d.x, d.z, d.v); break;
      case 'rim': sfx.rim(d.x, d.z, { soft: d.soft, hard: !d.soft }); break;
      case 'backboard': sfx.backboard(d.x, d.z); break;
      case 'swish': if (d.how !== 'dunk') sfx.swish(d.x, d.z); else { sfx.rim(d.x, d.z, { hard: true }); sfx.backboard(d.x, d.z); } break;
      case 'whistle': sfx.whistle(d.x, d.z, d.kind); break;
      case 'shot':
        // the building holds its breath on a Purdue three
        if (home && d.pts === 3) { exc.home = Math.max(exc.home, 0.62); lv.stand = Math.max(lv.stand, 0.6); }
        else if (!home) exc.home = Math.max(exc.home, 0.5);
        break;
      case 'score': {
        if (home) {
          const big = d.kind === 'dunk' || d.how === 'dunk' || d.pts === 3 || d.and1;
          if (d.ft) { roar(0.35, 0.8); exc.home = Math.max(exc.home, 0.5); lv.applause = 0.5; break; }
          roar(big ? 1.15 : 0.7, big ? 2.4 : 1.5);
          exc.home = big ? 1 : 0.82; lv.stand = 1; lv.applause = 1;
          if (big) { lv.jump = 1; kick(2.2); } else kick(0.8);
          const three = d.pts === 3, dunk = d.how === 'dunk' || d.kind === 'dunk';
          const msg = dunk ? 'SLAM!' : three ? 'THREE!' : d.and1 ? 'AND ONE!' : ['BUCKET!', 'BOILER UP!', 'HAMMER DOWN!'][Math.floor(Math.random() * 3)];
          flash(msg, big ? 3 : 2, `#${d.num ?? ''}  PURDUE ${d.home} - ${d.away}`);
          ledMsg({ t: dunk ? 'SLAM DUNK!' : three ? 'THREE!' : 'BOILER UP!', c: GOLD, italic: true }, 4);
          ribbon(three ? 'BOILERMAKER THREE!' : dunk ? 'SLAM!' : 'BOILER UP!');
          if (three) sfx.pa('three'); else if (dunk) sfx.pa('dunk'); else if (Math.random() < 0.45) sfx.pa('score', 0.8);
          if (big && bandFree() && S.ph !== 'timeout') au.play('stinger', { level: 0.9 });
          if (S.run && S.run[0] >= 8 && Math.random() < 0.5) setTimeout(() => au.startChant('boilerup', 3), 2200);
        } else {
          if (d.ft) break;
          sfx.groan(d.pts === 3 ? 0.9 : 0.55); exc.home = 0.18; exc.away = 1; lv.stand = 0;
          lv.applause = 0.12; vb.flash = 0;
        }
        break;
      }
      case 'miss':
        if (home) { if (d.kind !== 'ft') sfx.groan(d.kind === 'three' ? 0.6 : 0.35); exc.home = Math.max(0.3, exc.home - 0.15); }
        else { exc.home = Math.max(exc.home, 0.66); lv.applause = Math.max(lv.applause, 0.35); if (d.kind === 'ft') roar(0.5, 0.9); }
        break;
      case 'airball': if (!home) { roar(0.4, 0.8); } break;
      case 'airballChant': au.stopChant(); setTimeout(() => au.startChant('airball', 4), 600); break;
      case 'block': if (home) { roar(0.95, 1.8); exc.home = 0.95; lv.stand = 1; kick(1.4); flash('REJECTED!', 2.2); ledMsg({ t: 'REJECTED!', c: GOLD }, 3); } else sfx.groan(0.5); break;
      case 'steal': if (home) { roar(0.75, 1.4); exc.home = 0.85; lv.stand = Math.max(lv.stand, 0.7); } else sfx.groan(0.45); break;
      case 'rebound': if (d.off && home) roar(0.4, 0.8); else if (!d.off && home && !d.ft) lv.applause = Math.max(lv.applause, 0.3); break;
      case 'foul':
        if (d.team === 0) { // foul on Purdue: the building lets the officials hear about it
          lv.boo = Math.random() < 0.7 ? 1 : 0.5; exc.home = Math.max(exc.home, 0.55);
          if (Math.random() < 0.3) sfx.pa('foul', 0.7);
        } else { roar(0.45, 0.9); lv.applause = 0.5; if (d.shooting) ledMsg({ t: d.and1 ? 'AND ONE!' : 'FREE THROWS', c: GOLD }, 3); }
        break;
      case 'violation': if (d.team === 1) { roar(0.85, 1.6); kick(0.9); flash('SHOT CLOCK!', 2); } else sfx.groan(0.5); break;
      case 'ftSetup':
        ftHome = d.team === 0;
        if (!ftHome && d.n === 1) { exc.home = Math.max(exc.home, 0.7); } // Paint Crew waves at the shooter
        break;
      case 'buzzer': sfx.horn(d.kind === 'end' ? 'end' : d.kind === 'shot' ? 'shot' : 'short'); if (d.kind === 'end') { roar(0.7, 2); } break;
      case 'timeout': {
        au.stopChant(); sfx.chime(); setTimeout(() => sfx.pa('timeout', 0.9), 900);
        lv.applause = 0.6;
        const song = d.media ? (Math.random() < 0.5 ? 'march' : 'groove') : (d.team === 1 ? 'groove' : 'fanfare');
        setTimeout(() => { if (S.ph === 'timeout') au.play(song, { onEnd: () => { if (S.ph === 'timeout') au.play(song === 'march' ? 'cadence' : 'fanfare'); } }); }, 2600);
        vb.mode = d.team === 1 ? 'noise' : 'fan'; vb.modeT = 8; ledMsg({ t: 'MAKE SOME NOISE!', c: GOLD }, 10);
        ribbon(d.media ? 'MEDIA TIMEOUT' : d.team === 0 ? 'TIMEOUT PURDUE' : 'TIMEOUT INDIANA', 10);
        break;
      }
      case 'timeoutEnd': au.stopBand(0.6); vb.mode = 'live'; lv.applause = 0.5; exc.home = Math.max(exc.home, 0.55); break;
      case 'tip': roar(0.8, 1.6); lv.stand = 1; break;
      case 'periodStart': sfx.pa('boilerup'); if (bandFree()) au.play('fanfare'); roar(0.7, 1.6); break;
      case 'halftime':
        roar(0.75, 2.2); lv.applause = 1; vb.mode = 'msg'; vb.msg = 'HALFTIME'; vb.sub = `PURDUE ${d.home} - INDIANA ${d.away}`; vb.modeT = 999;
        setTimeout(() => au.play('march', { onEnd: () => au.play('groove') }), 3500); break;
      case 'overtime': roar(0.8, 2); vb.mode = 'msg'; vb.msg = 'OVERTIME'; vb.sub = 'BOILER UP!'; vb.modeT = 999; setTimeout(() => au.play('fanfare'), 2500); break;
      case 'final':
        roar(d.win === 0 ? 1.2 : 0.4, d.win === 0 ? 5 : 1.5); lv.stand = 1; if (d.win === 0) { lv.jump = 1; kick(2.5); }
        vb.mode = 'final'; vb.modeT = 999; ledMsg({ t: d.win === 0 ? 'BOILERS WIN!' : 'FINAL', c: GOLD, italic: true }, 30);
        setTimeout(() => au.play('fanfare', { onEnd: () => au.play('march') }), 2500); break;
      case 'newGame': vb.mode = 'msg'; vb.msg = 'WELCOME TO MACKEY'; vb.sub = 'PURDUE vs INDIANA'; vb.modeT = 12; sfx.pa('welcome'); au.play('cadence'); break;
      default: break;
    }
  }

  // crowd / chant / band logic shared inside and out (vis = inside)
  function tick(dt, vis) {
    const ph = S.ph, inPlay = game.inPlay();
    // excitement relaxes toward a game-state baseline: louder late in close games, a buzz when Purdue leads big
    const late = S.half >= 2 && S.clock < 300 ? 1 - S.clock / 300 : 0, margin = S.home - S.away;
    const base = clamp(0.32 + 0.25 * late * (Math.abs(margin) < 8 ? 1 : 0.4) + (margin > 12 ? 0.06 : 0) + 0.04 * Math.sin(performance.now() * 0.0003), 0.25, 0.75);
    exc.home += (base - exc.home) * Math.min(1, dt * 0.3);
    exc.away += (0.15 - exc.away) * Math.min(1, dt * 0.3);
    exc.spike = Math.max(0, exc.spike - dt * 0.6);
    lv.stand = Math.max(late > 0.5 && Math.abs(margin) < 6 ? 0.8 : 0, lv.stand - dt * 0.12);
    lv.jump = Math.max(0, lv.jump - dt * 0.25);
    lv.boo = Math.max(0, lv.boo - dt * 0.35);
    lv.applause = Math.max(0, lv.applause - dt * 0.28);
    lv.roarT = Math.max(0, lv.roarT - dt);
    const ftAway = (ph === 'ft' || ph === 'ftShot') && !ftHome;
    const ftHomeNow = (ph === 'ft' || ph === 'ftShot') && ftHome;
    lv.ft += ((ftAway ? 1 : 0) - lv.ft) * Math.min(1, dt * 3);
    lv.quiet += ((ftHomeNow && ph === 'ftShot' ? 1 : 0) - lv.quiet) * Math.min(1, dt * 4);
    // chants: defence when Indiana has the ball in the half court, "let's go Boilers" / "boiler up" otherwise
    chantCool -= dt; cadCool -= dt;
    if (!au.chanting && bandFree() && chantCool < 0) {
      if (inPlay && S.off === 1 && (ph === 'set' || ph === 'bring') && Math.random() < dt * 0.6) { au.startChant('defense', 5 + Math.floor(Math.random() * 4)); chantCool = 12 + Math.random() * 10; if (vis) { vb.mode = 'defense'; vb.modeT = 7; ledMsg({ t: 'DEFENSE', fence: true }, 7); } }
      else if (inPlay && S.off === 0 && ph === 'set' && Math.random() < dt * 0.08) { au.startChant(Math.random() < 0.6 ? 'letsgo' : 'boilerup', 3); chantCool = 20 + Math.random() * 15; }
      else if (['dead', 'foul'].includes(ph) && Math.random() < dt * 0.1) { au.startChant('stomp', 3); chantCool = 15; }
    }
    if (au.chanting && S.off === 0 && au.chanting === 'defense' && !inPlay) au.stopChant();
    if (bandFree() && cadCool < 0 && ['dead', 'foul'].includes(ph) && Math.random() < dt * 0.15) { au.play('cadence', { level: 0.8 }); cadCool = 40 + Math.random() * 30; }
    lv.chant += ((au.chanting && au.chanting !== 'airball' ? 1 : 0) - lv.chant) * Math.min(1, dt * 4);
    // beat for the fans and the cheerleaders: band > chant > free-running
    const bb = au.bandBeat(), cb = au.chantBeat();
    if (bb >= 0) { S.beat = bb; S.bpm = 0; } else if (cb >= 0) { S.beat = cb; S.bpm = 0; } else S.bpm = 2.2;
    if (bb >= 0 && au.bandName !== 'cadence') lv.jump = Math.max(lv.jump, au.bandName === 'groove' ? 0.9 : 0.5);
    lv.rumble = Math.max(lv.jump * 0.9, lv.chant * (au.chanting === 'defense' || au.chanting === 'stomp' ? 0.6 : 0.3));
  }

  function mixFor(vis) {
    const e = Math.max(exc.home, exc.spike * 0.9), ee = e * e;
    return {
      murmur: (0.4 + 0.1 * e) * (1 - 0.65 * lv.quiet) * (vis ? 1 : 0.9),
      cheer: (0.03 + ee * 0.55 + lv.ft * 0.32 + exc.away * 0.04) * (1 - 0.8 * lv.quiet),
      cheerFast: exc.spike > 0.5,
      cheerBright: clamp(e + lv.ft * 0.3, 0, 1),
      applause: 0.02 + lv.applause * 0.5,
      rumble: 0.06 + lv.rumble * 0.45 + exc.spike * 0.25,
      boo: lv.boo * 0.7,
    };
  }

  function boards(dt) {
    // videoboard
    vb.t -= dt; vb.flash = Math.max(0, vb.flash - dt);
    if (vb.modeT < 900) { vb.modeT -= dt; if (vb.modeT <= 0 && !['halftime', 'final'].includes(S.ph)) { vb.mode = S.ph === 'timeout' ? (vb.mode === 'noise' ? 'fan' : vb.mode === 'fan' ? 'msg' : 'noise') : 'live'; vb.modeT = S.ph === 'timeout' ? 7 : 999; if (vb.mode === 'msg' && S.ph === 'timeout') { vb.msg = 'BOILER UP!'; vb.sub = 'PAINT CREW, GET LOUD'; } } }
    if (S.ph !== 'halftime' && S.ph !== 'final' && vb.modeT >= 900 && vb.mode !== 'live' && vb.mode !== 'defense') vb.mode = 'live';
    if (vb.t <= 0 && vbCtx) {
      vb.t = vb.mode === 'live' && vb.flash <= 0 ? 0.4 : 0.2; vb.frame++;
      const pl = game.players.filter((p) => !p.hidden).map((p) => ({ x: p.x, z: p.z, team: p.team }));
      drawVideoboard(vbCtx, 1024, 512, {
        home: S.home, away: S.away, clock: game.clockText(), shot: game.shotText(), period: game.periodText(), fouls: S.fouls, tos: S.tos,
        bonus: [S.fouls[1] >= 7, S.fouls[0] >= 7], arrow: S.arrow, frame: vb.frame, players: pl, ball: { x: game.B.x, z: game.B.z, y: game.B.y },
        mode: vb.flash > 0 ? 'live' : vb.mode, msg: vb.flash > 0 ? vb.msg : vb.mode === 'fan' ? 'PAINT CREW CAM' : vb.msg, msgSub: vb.sub,
        flash: vb.flash > 0 ? Math.min(1, vb.flash * 1.5) : 0, meter: clamp(Math.max(exc.home, exc.spike) * 0.9 + 0.1 * Math.random(), 0, 1),
      });
      parts.vbTex.needsUpdate = true;
    }
    // LED boards (baseline, scorer's table, videoboard rings)
    led.t -= dt; led.pt += dt;
    if (led.msg && led.t <= 0) { led.msg = null; led.dirty = true; }
    if (led.msg && led.pt > 0.33) { led.pt = 0; led.phase ^= 1; led.dirty = true; }
    if (led.dirty && ledCtx) { led.dirty = false; drawLedBoard(ledCtx, 2048, 128, led.msg, led.phase); parts.ledTex.needsUpdate = true; }
    parts.ledTex.offset.x = led.msg ? 0 : (parts.ledTex.offset.x + dt * 0.03) % 1;
    // ribbon board with the live score
    ribbonT -= dt; ribbonMsgT -= dt;
    if (ribbonMsgT <= 0) ribbonMsg = null;
    if (ribbonT <= 0 && ribCtx) {
      ribbonT = 1;
      drawRibbon(ribCtx, 2048, 64, { home: S.home, away: S.away, period: game.periodText(), clock: game.clockText(), msg: ribbonMsg });
      parts.ribbonTex.needsUpdate = true;
    }
    parts.ribbonTex.offset.x = (parts.ribbonTex.offset.x + dt * 0.012) % 1;
    // shot clocks
    if (shotCtx) {
      const k = game.clockText() + '|' + game.shotText();
      if (k !== shotKey) { shotKey = k; drawShotClock(shotCtx, 256, 160, { clock: game.clockText(), shot: game.shotText() }); parts.shotTex.needsUpdate = true; }
    }
  }

  // camera: bleacher bounce. Strongest in the Paint Crew sections and when the whole bowl jumps.
  function feel(dt, lx, ly, lz) {
    const r = Math.hypot(lx, lz), deg = ((Math.atan2(lz, lx) * 180 / Math.PI) + 360) % 360;
    const stuLower = ((deg > 55 && deg < 125) || (deg > 235 && deg < 305)) && r > 13 && r < 31 && ly < 7.5;
    const stuUpper = deg > 245 && deg < 295 && r > 31 && r < 46 && ly > 6;
    const inStands = r > 13 && r < 46 && ly > 1.4;
    const stu = stuLower || stuUpper ? 1 : inStands ? 0.45 : 0.18;
    shake = Math.max(0, shake - dt * 1.6);
    const beat = Math.abs(Math.sin(Math.PI * (S.beat || 0)));
    const k = stu * (lv.jump * 1.3 + lv.rumble * 0.6 + exc.spike * 0.8) + shake * (0.5 + stu);
    const pl = ctx.player;
    if (pl && k > 0.02) pl._shakeKick = Math.max(pl._shakeKick || 0, Math.min(3, k * (0.6 + 0.6 * beat)));
    // additive vertical bounce (the camera is recomputed from the player every frame, so nothing to undo)
    bobT += dt;
    const target = stu * (0.022 * lv.jump * beat + 0.01 * lv.rumble * beat) + 0.012 * shake * Math.sin(bobT * 21);
    bob += (target - bob) * Math.min(1, dt * 20);
    if (Math.abs(bob) > 1e-4 && !ctx.debugCam) ctx.camera.position.y += bob;
  }

  function update(dt) {
    const c = ctx.camera.position, [lx, lz] = K.toLocal(c.x, c.z), ly = c.y - K.oy, d = Math.hypot(lx, lz);
    game.update(Math.min(dt, 0.1), true);
    tick(dt, true);
    // crowd shader
    const ft = lv.ft;
    U.uHome.value = clamp(Math.max(exc.home, exc.spike) * (1 - 0.5 * lv.quiet), 0, 1);
    U.uAway.value = exc.away;
    U.uStand.value = lv.stand; U.uJump.value = clamp(lv.jump, 0, 1); U.uBoo.value = lv.boo; U.uFT.value = ft;
    U.uChant.value = lv.chant; U.uBand.value = au.bandPlaying ? 1 : Math.max(0, U.uBand.value - dt);
    const bb = au.bandBeat(), cb = au.chantBeat();
    U.uBeat.value = (bb >= 0 ? bb : cb >= 0 ? cb : (S.beat || 0)) % 64;
    // the wave (rarely, in lulls with Purdue comfortably ahead)
    tod -= dt;
    if (tod < 0 && S.home - S.away > 10 && game.inPlay() && Math.random() < dt * 0.01) tod = 16;
    if (tod > 0) { U.uWaveOn.value = Math.min(1, U.uWaveOn.value + dt); U.uWavePos.value = (U.uWavePos.value + dt * 0.07) % 1; } else U.uWaveOn.value = Math.max(0, U.uWaveOn.value - dt);
    boards(dt);
    feel(dt, lx, ly, lz);
    // sound: inside the bowl at full level; if the camera wanders off (pause cinematic) fade out
    const rx = ctx.camera.matrixWorld.elements[0], rz = ctx.camera.matrixWorld.elements[2];
    const lev = d < 50 ? 1 : clamp(1 - (d - 50) / 40, 0, 1);
    au.update(dt, lev > 0 ? 'inside' : 'off', 1.35 * lev, { x: lx, y: ly, z: lz, rx, rz }, mixFor(true), ly > 4.5 && d > 39 ? 2400 : 18000);
  }

  const live = { game, update, tick, mixFor, onEvent, audio: au, exc, lv, inside };
  LIVE = live;
  return live;
}
