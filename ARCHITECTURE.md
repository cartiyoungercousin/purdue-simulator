# Purdue Simulator — architecture & module contract

Static site, no build step. ES modules, Three.js r170 from jsDelivr via import map:

```html
<script type="importmap">{"imports":{
  "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script>
```

Always `import * as THREE from 'three'` and `import { X } from 'three/addons/.../X.js'`.
Every path inside the site is **relative** (GitHub Pages serves it under `/purdue-simulator/`).

## Coordinates & data (`data/campus.json`)

* Units are meters. `x` = east, `z` = **south**, `y` = up. Origin = Purdue Bell Tower (40.42728 N, -86.91407 W).
  North is `-z`. Ground is flat at `y = 0`.
* Polygons are flat arrays `[x0,z0,x1,z1,...]`, not closed (last != first).
* `buildings[]`: `{p, h, mh?, k, n?, holes?, roof?, c?, m?, lm?}`
  * `h` height (m) of the top, `mh` min height (bottom, for overhangs/parts), `k` kind:
    `univ | house | apt | dorm | garage | shed | roof | church | retail | parking | greenhouse | industrial | stadium`
  * `n` name, `roof` OSM roof shape (gabled/hipped/pyramidal/dome...), `c` colour, `m` material.
  * Researched real-world facts (`data/building_facts.json`, baked in by `node tools/apply_facts.mjs [raw_osm.json]`,
    re-run after `tools/preprocess.py`): `st` exterior material (`red-brick | buff-brick | limestone | brick+limestone |
    brick+glass | glass-metal | concrete | siding | metal`), `rf` roof (`flat | red-tile-hipped | red-tile-gabled |
    slate-gabled | shingle-* | metal-gabled | dome | barrel | mixed`), `ho` = height came from an OSM tag (kept),
    `fx` = facts applied (`n` by name, `p` by point, `a` footprint added from Purdue's GIS layer). `h` is then the
    real floor count x the facade's floor height, so window rows match the real floors.
  * `lm` = landmark key. **Generic world code must not mesh or collide `lm` buildings** — the landmark module
    for that key replaces them. (Still label them and draw them on the minimap.)
* `roads[]`: `{t, w, p, n?, br?, fw?, ow?}` — `t` = OSM highway type (primary, secondary, tertiary, residential,
  service, unclassified, footway, path, cycleway, steps, pedestrian, track, *_link), `w` width in m, `p` polyline.
  * Baked by `node tools/road_tags.mjs [raw_osm.json]` (re-run after `tools/preprocess.py`; idempotent) from OSM tags
    preprocess drops: crossings (`fw:'crossing'`, also set on `highway=cycleway + cycleway=crossing` ways, flagged `xc`)
    get `cm` marking style (`z` continental | `l` two lines | `d` ladder | `n` unmarked) and `cs:1` if signalised;
    vehicular ways get `ln` lanes, `lf`/`lb` lanes forward/backward, `tf`/`tb` turn:lanes (`|`-separated),
    `bk` bike facility `'left,right'` (`lane` | `shared`), `pk` parallel parking `both|left|right` (left/right relative
    to the polyline direction). The tool also holds a short list of imagery-checked width/parking corrections (3rd Street).
* `areas[]`: `{t, p, holes?, n?}` sorted largest first. `t` in
  `grass | park | wood | sand | water | pool | pitch | court | track | parking | plaza | fountain | dirt | lot`.
* `rails[]`, `streams[]`: polylines. `trees`, `lamps`, `benches`, `signals`, `bins`: flat `[x,z,...]` points.
* `pois[]`: `{n, x, z, t, p?}` named artwork/fountains/parks/stadiums.
* `landmarks{key}`: `{x, z, a?, p?, h?, n?, holes?}` — centroid, `a` = angle (rad) of the footprint's longest
  edge measured as `atan2(dz, dx)`, `p` footprint polygon, `h` OSM height. Keys:
  `bellTower, memorialUnion, hovde, elliott, mackey, armstrong, rossAde, purdueMall, engineeringFountain,
  loebFountain, johnPurdueStatue, purdueMemorialFountain, blockP, stewart`.
  (Rotating a group so its local +x runs along the longest edge: `group.rotation.y = -a`.)

## Runtime context `ctx` (created in `js/main.js`)

```js
ctx = {
  THREE, scene, renderer, camera,
  data,                 // parsed campus.json
  settings,             // js/core/settings.js instance (get/set/onChange)
  quality,              // preset object, see settings.js QUALITY  (e.g. quality.shadows, quality.drawDistance,
                        //   quality.treeDensity (0..1), quality.anisotropy, quality.detail ('low'|'med'|'high'))
  uniforms: { uTime:{value}, uNight:{value}, uWet:{value}, uSnow:{value} },
        // shared uniform objects: uNight 0 (day) .. 1 (full night); uWet 0..1; uSnow 0..1 (snow cover).
        // Put them into custom/onBeforeCompile shaders to light windows at night, darken wet ground, etc.
  palette,              // shared colours (see main.js PALETTE)
  collide: {
    addPolygon(flatPts, minY, maxY),   // vertical prism; player can stand on top if it steps up onto it
    addCircle(x, z, r, minY, maxY),
    addBox(cx, cz, w, d, rotY, minY, maxY),  // w along local x, d along local z, rotation about y
  },
  labels: { add({ name, x, z, r }) },  // r = radius (m) within which the HUD shows the name
  onUpdate(fn),          // fn(dt, env) every frame
  progress(frac, text),  // loading progress for the current build step (0..1)
  env,                   // live environment, same object passed to update fns
}

env = {
  elapsed,      // seconds since start
  hour,         // local West Lafayette hour, fractional 0..24
  night,        // 0..1 (same as uniforms.uNight.value)
  sunDir,       // THREE.Vector3 normalised, pointing from scene TOWARD the sun
  weather,      // 'clear' | 'cloudy' | 'rain' | 'snow' | 'fog'
  wet, snow,    // 0..1
  player,       // THREE.Vector3 player position (feet)
  camera,
}
```

Shadows: the renderer has `shadowMap.enabled` (PCFSoft). Set `castShadow` / `receiveShadow` sensibly
(buildings & landmarks cast + receive; flat ground receives only; tiny props don't cast).

Night lighting: real `THREE.PointLight`s are expensive — use **emissive materials** that scale with
`ctx.uniforms.uNight.value` (update `material.emissiveIntensity` in an `onUpdate` callback, or use the uniform in
a shader). Bloom picks up anything with bright emissive. At most ~4 real lights per landmark, `castShadow=false`.

Performance rules: merge static geometry per material (`BufferGeometryUtils.mergeGeometries`), use
`InstancedMesh` for repeated objects, build the world in spatial chunks (~250 m) so frustum culling works,
avoid per-frame allocation, share materials/textures. Procedural textures come from `<canvas>` (no image files
needed); cache them.

## Module ownership

| Path | Owner | Exports |
|---|---|---|
| `index.html`, `js/main.js`, `js/core/*` | core (lead) | game loop, renderer, sky, player, post FX, collectibles, env |
| `js/world/*` | world agent | `export async function buildWorld(ctx)` → `{ update?(dt, env) }` |
| `js/landmarks/<key>.js` | landmark agents | `export function build(ctx, lm)` → `{ group, update?(dt, env) }` (adds group to scene itself or returns it; index.js adds it) |
| `js/landmarks/boilermakerSpecial.js` | landmark agent A | also `export function createBoilermakerSpecial({ scale=1, detail='high' })` → `THREE.Group` (used for collectibles) |
| `js/ui/*`, `css/ui.css` | UI agent | `export function createUI(ctx)` → UI API below |

### UI API (`js/ui/ui.js`)

```js
const ui = createUI({ settings, data });   // builds DOM inside #ui; menu shown immediately
ui.setProgress(frac, text)       // loading bar/% on the Play button
ui.setReady()                    // loading complete -> Play becomes clickable
ui.onPlay(cb)                    // Play pressed (also used for Resume)
ui.showMenu(paused=true)         // show menu (Esc/pause). Title text "Resume" when paused
ui.hideMenu()
ui.isMenuOpen()
ui.setCollectibles(found, total) // "TRAINS 3/12"
ui.toast(text, seconds=3)
ui.setLabel(nameOrNull)          // nearby building label (fades)
ui.setPrompt(textOrNull)         // e.g. "[E] Ring the bell"
ui.updateHUD({ x, z, heading, hour, weather, tempC, fps })  // every frame; heading = yaw radians (0 = facing north/-z, increasing turning left/CCW)
ui.setInfo({ timeText, weatherText, tempText, online })     // menu info block
ui.markCollectibles(listOf{ x, z, found })                  // minimap shows found ones only
```

Settings live in `js/core/settings.js` (`settings.get(key)`, `settings.set(key, v)`, `settings.onChange(fn)`),
persisted to localStorage. Keys are listed in that file.

## Later additions

- `js/core/gadgets.js`: jetpack, glider, skateboard and speed-line models and effects (`createGadgets(ctx)`). The player attaches them in `player.attachGadgets()`.
- `js/core/player.js`: movement modes (walk, jetpack, glider, board), photo mode, and the `events` queue that main.js drains to play sounds.
- `js/core/cinematic.js`: the landmark flyover shown behind the menu. While it runs, `env.player` is set to the shot's focus so LOD and shadows follow the camera.
- `js/core/audio.js`: everything you hear is synthesized, including the generative music. The UI requests sounds with `window` events `ui:sfx` (`flap|hover|click|open|close|toggle|map`).
- `js/world/life.js`: pedestrians, parked cars, bikes, banners and planters.
- `js/ui/flaps.js`: the split-flap departure board on the "West Lafayette Station" landing page.
- UI additions: `ui.setGadget({active, fuel, flying})`, `ui.setHudVisible(bool)`, the `ui:gadget` window event, and `altitude`/`speed` in `updateHUD`.
- `js/core/vehicle.js`: the drivable Boilermaker Special (`createVehicle(ctx, player)`); `player.driving` / `player.vehicle`, engine state in `player.vehicle.engine`, events `enter|exit|whistle|bell|crash:<0..1>` in `player.events`.
- `js/core/surface.js`: `createSurfaceMap(data).at(x, z, y)` → `'concrete'|'brick'|'asphalt'|'grass'|'stone'` (footstep sounds). `character.onStep(foot, intensity)` fires on each visible foot plant.
- `js/world/roads.js` crosswalks: painted only on the carriageway (kerb to kerb, clipped to the road surface, square to the road or along a skewed OSM crossing), style from `cm`, stop bars on signalised approaches, curb ramps in the kerbs. Published as `ctx.crosswalks[]` `{x, z, wx, wz (walk dir), dx, dz (road dir), hw, W, style, sig, kerbs: [[x,z],[x,z]] | null, host, way}` (road indices) for tactile pads / waiting pedestrians.
- `js/world/traffic.js`: moving cars, CityBus buses, cyclists, scooters and squirrels around `env.player` (`buildTraffic(ctx)` → `{ update, pushOut }`; horn events in `ctx.trafficEvents`).
- `js/world/seasons.js` + `ctx.uniforms.uSeason` (0 winter, 0.25 spring, 0.5 summer, 0.75 autumn) driven by `settings.season` ('live' follows the real date). `js/world/detail.js`: ground decals and street furniture.
- `js/landmarks/greek.js`: fraternity and sorority houses (buildings tagged `lm: 'greek'` with `g` = Greek letters, from `tools/greek_houses.json`); publishes `ctx.greekSpots` for the crowd in `life.js`.
- `js/ui/search.js`: address/building search at the top of the Destinations board; dispatches `ui:goto` `{x, z, name}` (main.js finds open ground nearby). Street addresses go to Nominatim on Enter (≤ 1 request/s, cached).
- Pausing: losing pointer lock shows a light "click to continue" overlay (`#resume`) instead of the menu; Esc again opens the menu. main.js also scales the render resolution between 55% and 100% to hold the frame rate.
- Rendering (`js/core/atmosphere.js`, `shadows.js`, `probe.js`, `sky.js`, `post.js`): daylight is physically calibrated (sun from air mass, sky scaled to measured clear-sky diffuse light, exposure adapts as E^-0.75; AgX tone mapping in post). `THREE.ShaderChunk` fog chunks are replaced with view-direction + height-aware aerial perspective (custom ShaderMaterials get it if they include all four fog chunks and merge `UniformsLib.fog`). Sun shadows are view-fitted cascades packed in ONE shadow-map atlas (1 sampler). `scene.environment` is always a single reused PMREM: calibrated sky + ground bounce, plus on high/ultra a reflection probe of the static campus (`ctx.uniforms.uEnvScene` = 1 when it contains the captured scene). Post: depth-only GTAO (uses the main depth buffer), bloom on pre-exposed HDR, CAS sharpening (`post.setSharpen(v|null)`).
