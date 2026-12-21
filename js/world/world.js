// World module entry: builds ground, roads, buildings, vegetation and props from campus.json.
import * as THREE from 'three';
import { getTextures } from './textures.js';
import { buildGround } from './ground.js';
import { buildRoads } from './roads.js';
import { buildBuildings } from './buildings.js';
import { buildVegetation } from './vegetation.js';
import { buildProps } from './props.js';
import { buildLife } from './life.js';
import { buildNature } from './nature.js';
import { buildHorizon } from './horizon.js';
import { buildSignals } from './signals.js';
import { buildDetail } from './detail.js';
import { infillData } from './infill.js';
import { buildDressing } from './dressing.js';
import { initWorldUniforms, updateWorldUniforms } from './shaders.js';
import { initSeasons } from './seasons.js';
import { loadPhotoTextures } from './photo.js';
import { buildContactAO } from './contact.js';
import { Grid, LodRegistry, pointInPoly, segDist2, yieldFrame } from './util.js';

const VEH = new Set(['primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'service', 'primary_link', 'secondary_link', 'tertiary_link', 'track']);

function makeSegGrid(data) {
  const grid = new Grid(30);
  for (let id = 0; id < data.roads.length; id++) {
    const r = data.roads[id];
    const p = r.p;
    if (!p || p.length < 4) continue;
    const veh = VEH.has(r.t);
    let w = r.w || (veh ? 6 : 2);
    w = veh ? Math.min(w, 24) : r.fw === 'crossing' ? Math.min(w, 4) : Math.min(w, 8);
    const hw = w / 2;
    const major = r.t === 'primary' || r.t === 'secondary' || r.t === 'primary_link' || r.t === 'secondary_link';
    for (let i = 0; i < p.length / 2 - 1; i++) {
      const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3];
      const l = Math.hypot(bx - ax, bz - az);
      if (l < 1e-3) continue;
      const dx = (bx - ax) / l, dz = (bz - az) / l;
      const s = { ax, az, bx, bz, dx, dz, nx: dz, nz: -dx, hw, veh, major, id, t: r.t, cross: r.fw === 'crossing' };
      grid.addBox(Math.min(ax, bx) - hw, Math.min(az, bz) - hw, Math.max(ax, bx) + hw, Math.max(az, bz) + hw, s);
    }
  }
  return grid;
}

export async function buildWorld(ctx) {
  const t0 = performance.now();
  const root = new THREE.Group();
  root.name = 'world';
  ctx.scene.add(root);
  const lod = new LodRegistry();
  const sub = (a, b) => Object.assign(Object.create(ctx), { progress: (f, t) => ctx.progress(a + (b - a) * Math.min(1, Math.max(0, f)), t) });

  ctx.progress(0, 'Firing bricks (textures)');
  await yieldFrame();
  const tex = getTextures(ctx);
  initWorldUniforms(ctx, tex);
  loadPhotoTextures(ctx);
  const seasons = initSeasons(ctx);
  ctx.progress(0.08, 'Surveying the ground');
  await yieldFrame();

  const segGrid = makeSegGrid(ctx.data);
  const nearestSeg = (x, z, maxD, filter) => {
    let best = null, bd = maxD * maxD;
    segGrid.query(x, z, maxD, (s) => {
      if (filter && !filter(s)) return;
      const d2 = segDist2(x, z, s.ax, s.az, s.bx, s.bz);
      if (d2 < bd) { bd = d2; best = s; }
    });
    if (!best) return null;
    const s = best;
    const l2 = (s.bx - s.ax) ** 2 + (s.bz - s.az) ** 2;
    let t = ((x - s.ax) * (s.bx - s.ax) + (z - s.az) * (s.bz - s.az)) / l2;
    t = Math.max(0, Math.min(1, t));
    return { s, d: Math.sqrt(bd), qx: s.ax + (s.bx - s.ax) * t, qz: s.az + (s.bz - s.az) * t };
  };
  const onAnyWay = (x, z, margin = 0) => segGrid.query(x, z, 1, (s) => {
    const r = s.hw + margin;
    return segDist2(x, z, s.ax, s.az, s.bx, s.bz) < r * r;
  });

  const ground = await buildGround(sub(0.08, 0.2), tex, root, lod);
  const horizon = buildHorizon(ctx, root, ground.materials);
  void horizon;
  const roads = await buildRoads(sub(0.2, 0.38), tex, root, lod, ground.materials);
  const bld = await buildBuildings(sub(0.38, 0.75), tex, root, lod);

  buildContactAO(ctx.data, bld.footprints);
  // footprint lookup for placement exclusion
  const fpGrid = new Grid(60);
  for (const f of bld.footprints) fpGrid.addBox(f.bb[0], f.bb[1], f.bb[2], f.bb[3], f);
  const inBuilding = (x, z) => fpGrid.query(x, z, 0, (f) => x >= f.bb[0] && x <= f.bb[2] && z >= f.bb[1] && z <= f.bb[3] && pointInPoly(x, z, f.p, f.holes));
  const helpers = { inBuilding, nearRoad: onAnyWay, onAnyWay, nearestSeg, segGrid, textures: tex, footprints: bld.footprints, decks: bld.decks };

  try { infillData(ctx, helpers); } catch (e) { console.warn('[infill] failed', e); }
  ctx.progress(0.75, 'Planting trees');
  await yieldFrame();
  const veg = await buildVegetation(sub(0.75, 0.93), root, helpers);
  ctx.progress(0.93, 'Placing lamps and benches');
  await yieldFrame();
  const props = buildProps(sub(0.93, 0.97), root, helpers);
  ctx.progress(0.97, 'Bringing campus to life');
  await yieldFrame();
  const life = buildLife(sub(0.97, 0.99), root, helpers);
  const nature = buildNature(ctx, root, helpers);
  const signals = buildSignals(ctx, root, helpers);
  const detailW = buildDetail(ctx, root, helpers);
  let dressing = { update() {}, stats: {} };
  try { dressing = buildDressing(ctx, root, helpers); } catch (e) { console.warn('[dressing] failed', e); }
  root.updateMatrixWorld(true);

  const env0 = ctx.env || { player: new THREE.Vector3(), night: 0 };
  veg.update(0, env0, true);
  props.update(0, env0);
  life.update(0, env0, true);
  nature.update(0, env0, true);
  detailW.update(0, env0, true);
  lod.update(env0.player ? env0.player.x : 0, env0.player ? env0.player.z : 0, ctx.quality.drawDistance || 1600);
  ctx.progress(1, 'World ready');
  if (typeof console !== 'undefined') console.info(`[world] built in ${Math.round(performance.now() - t0)} ms: ${veg.count} trees, ${veg.bushCount} shrubs, ${props.lamps} lamps, ${life.cars} cars, ${life.bikes} bikes, ${life.people} people, ${life.doors} doors, ${nature.grass} grass tufts, ${nature.leaves} leaves, ${nature.birds} birds, ${signals.junctions} signalised junctions (${signals.heads} heads, ${signals.signs} name signs, State/Grant paint: ${signals.stateGrant}); detail ${JSON.stringify(detailW.stats)}`);

  let lodTimer = 0;
  return {
    group: root,
    update(dt, env) {
      updateWorldUniforms(env);
      seasons.update(dt);
      veg.update(dt, env);
      nature.update(dt, env);
      detailW.update(dt, env);
      dressing.update(dt, env);
      bld.update?.(dt, env);
      props.update(dt, env);
      life.update(dt, env);
      lodTimer += dt;
      if (lodTimer > 0.25 && env.player) {
        lodTimer = 0;
        const e = ctx.camera ? ctx.camera.position : env.player;
        lod.update(e.x, e.z, (ctx.quality.drawDistance || 1600) + 150, e.y);
      }
    },
  };
}
