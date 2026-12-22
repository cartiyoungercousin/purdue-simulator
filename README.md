# Purdue Simulator

A walkable, 1:1 3D simulator of Purdue University's West Lafayette campus that runs in your browser.

**Play:** https://cartiyoungercousin.github.io/purdue-simulator/

- **Real campus layout:** every building, road, footpath, lawn, parking lot and tree comes from OpenStreetMap, at real scale and height.
- **Hand-modeled landmarks, checked against real photos:** Purdue Bell Tower (walk through its arches; the clock shows the real time), Engineering Fountain, Gateway to the Future arch, Unfinished Block P, Loeb Fountain, the John Purdue memorial, Purdue Memorial Union, University Book Store, Hovde Hall, Elliott Hall of Music, Neil Armstrong Hall and statue, Mackey Arena, Ross–Ade Stadium and the Boilermaker Special. Fraternity and sorority houses carry their chapter letters.
- **A living campus:** crowds that surge at class changes (:20 and :50 on weekdays), moving traffic that stops at real signals, CityBus buses, cyclists and e-scooters, campus squirrels, and Greek-house life on the porches and lawns.
- **Seasons that follow the real date:** bare branches in winter, blossoms in spring, Purdue's maples turning in autumn (or pick a season yourself).
- **Drive the Boilermaker Special** around campus, with whistle, bell and steam.
- **Go anywhere by typing** a building name, code (WALC, LWSN…), street or street address.
- **Beautiful details:** reflective windows you can see into, flower beds, bike racks, blue-light phones, wind-blown grass, fallen leaves, ivy, cloud shadows, puddles that reflect the sky, snow on roofs and trees, floodlit landmarks at night, sun glare with god rays, bird flocks, walking students, parked and moving cars. Beyond campus the Wabash valley, West Lafayette and Lafayette fill the horizon.
- **Golden hour by default:** the sim opens at today's real golden hour with clear skies (the sun position is computed for the date, so it's right in any season). Switch to the live West Lafayette clock (America/Indiana/Indianapolis) and live weather from Open-Meteo, or pick any time and weather yourself, under Conditions (O).
- **Photoreal rendering:** sunlight and sky light computed from the real sun position and atmosphere, AgX tone mapping, two-cascade soft shadows, ambient occlusion, aerial-perspective haze, a live reflection probe so windows and wet roads reflect the actual campus, and windows and lamps that light up at night.
- **Photo-scanned materials:** CC0 brick, Indiana-limestone-toned stone, concrete, asphalt, pavers, slate, clay tile, gravel, bark, leaves and grass, plus realistic oaks, maples, honey locusts, spruces, pines and clipped hedges that change with the seasons.
- **Collectibles:** 12 golden Boilermaker Specials are hidden around campus.
- **Gadgets:** a jetpack (fly up and land on any rooftop), a glider (launch with an updraft, or switch to it mid-flight from the jetpack), a skateboard, and a photo mode that saves PNG screenshots.
- **Sound:** generative ambient music that changes between day and night, plus synthesized footsteps that change with the surface (concrete, brick, grass, snow, puddles), jetpack roar, wind rush, birds, fountains, a distant freight horn, and the Bell Tower striking the hour.
- **First- and third-person** walking, sprinting and jumping, with a minimap, a full campus map and building names that appear as you get close.

## Controls

Controls are shown on screen: a controls card (press H to hide it), hints for the gadget you're using, and a key strip on the landing page.

| Key | Action |
|---|---|
| W A S D | Walk |
| Shift | Sprint |
| Space | Jump; hold to thrust with the jetpack; deploy or release the glider mid-air |
| 1 2 3 4 | Walk, jetpack, glider, skateboard |
| A / D, W / S (gliding) | Bank, and dive or flare |
| C | Camera follows your heading while flying (on/off) |
| P | Photo mode (Enter saves a picture) |
| R | Return to spawn (Bell Tower) |
| J | Destinations: type an address or building to go there, or fast travel to landmarks and a "Sky View" glider drop |
| E (at the Boilermaker Special) | Drive it: W/S throttle and brake, A/D steer, Space handbrake, G whistle, B bell, C camera, E get out |
| H | Show/hide the on-screen controls card |
| O | Conditions: weather (incl. thunderstorm), season, golden hour / live clock / time presets, time-lapse 60×/600× |
| Mouse | Look around (click to capture the mouse) |
| V | Switch between first and third person |
| M | Full map |
| E | Interact (ring the bell, blow the train whistle) |
| T | Move the clock forward an hour |
| F | FPS counter |
| Esc | Pause (click or press any key to continue); press again for the menu |

On touch screens, drag the left half to move and the right half to look. Double-tap to jump.

## Tech

This is a static site with no build step. It uses ES modules, with [Three.js](https://threejs.org) r170 loaded from jsDelivr through an import map. Geometry is generated at runtime from `data/campus.json`: buildings, roads, trees and landmarks. Surfaces use a small set of photo-scanned CC0 textures in `assets/` (about 5 MB, loaded progressively; the procedural look is used until they arrive). The only model files are the bronze statues in `assets/statues/`, baked offline by `tools/bake_statues.mjs` and fetched at idle moments.

```
index.html            import map + entry
js/main.js            boot, loading, game loop
js/core/              renderer pieces: sky & day/night, player & character, collision, post FX, weather, audio, collectibles
js/world/             procedural campus from OSM data (buildings, roads, ground, trees, props)
js/landmarks/         hand-modeled landmarks
js/ui/, css/ui.css    blueprint-style menu and HUD
data/campus.json      preprocessed OpenStreetMap extract (local meters, origin = Bell Tower)
tools/                Overpass fetch + preprocessing scripts (Python) and a headless smoke test (Node)
```

To run it locally, serve the folder over HTTP. ES modules don't load from `file://`.

```
python -m http.server 8000
```

Then open http://localhost:8000.

For a headless smoke test of the world and landmark builders (no WebGL needed), run:

```
npm install
npm run check
```

To regenerate the map data:

```
python tools/fetch_osm.py
python tools/preprocess.py
```

## Credits

- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the Open Database License (ODbL).
- Weather by [Open-Meteo](https://open-meteo.com).
- Address search by [Nominatim](https://nominatim.org) (OpenStreetMap data). Greek-house locations were geocoded with the U.S. Census Bureau geocoder.
- Photo-scanned textures from [ambientCG](https://ambientcg.com) (CC0). See `assets/LICENSES.md`.
- The bronze statues' bodies are posed and dressed from the [MakeHuman](http://www.makehumancommunity.org) base mesh, skeleton and targets (CC0).
- Landmarks were modelled by comparing against freely licensed photos on Wikimedia Commons; no photos are included in the project.
- Inspired by the MIT campus simulator. This is an unofficial fan project and is not affiliated with Purdue University.

Code is released under the MIT License.
