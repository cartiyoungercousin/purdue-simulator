# Purdue Simulator

A walkable, 1:1 3D simulator of Purdue University's West Lafayette campus that runs in your browser.

**Play:** https://cartiyoungercousin.github.io/purdue-simulator/

- **Real campus layout:** every building, road, footpath, lawn, parking lot and tree comes from OpenStreetMap, at real scale and height.
- **Hand-modeled landmarks:** Purdue Bell Tower (walk through its arches; the clock shows the real time), Engineering Fountain, Unfinished Block P, Loeb Fountain, the John Purdue memorial, Purdue Memorial Union, Hovde Hall, Elliott Hall of Music, Neil Armstrong Hall and statue, Mackey Arena, Ross–Ade Stadium and the Boilermaker Special.
- **Beautiful details:** windows you can see into, wind-blown grass, fallen leaves, ivy, cloud shadows, puddles that reflect the sky, snow on roofs and trees, floodlit landmarks at night, sun glare with god rays, bird flocks, walking students and parked cars. Beyond campus the Wabash valley, West Lafayette and Lafayette fill the horizon.
- **Live West Lafayette sky:** the sun and moon follow the real local time (America/Indiana/Indianapolis). Weather comes live from Open-Meteo (rain, snow, fog and clouds), or you can pick it yourself.
- **Lighting and effects:** shadows, ambient occlusion, bloom, fog, and windows and lamps that light up at night.
- **Collectibles:** 12 golden Boilermaker Specials are hidden around campus.
- **Gadgets:** a jetpack (fly up and land on any rooftop), a glider (launch with an updraft, or switch to it mid-flight from the jetpack), a skateboard, and a photo mode that saves PNG screenshots.
- **Sound:** generative ambient music that changes between day and night, plus synthesized footsteps, jetpack roar, wind rush, birds, fountains, a distant freight horn, and the Bell Tower striking the hour.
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
| J | Destinations board (fast travel to 13 landmarks, plus a "Sky View" glider drop) |
| H | Show/hide the on-screen controls card |
| O | Conditions: weather (incl. thunderstorm), time of day presets, live clock, time-lapse 60×/600× |
| Mouse | Look around (click to capture the mouse) |
| V | Switch between first and third person |
| M | Full map |
| E | Interact (ring the bell, blow the train whistle) |
| T | Move the clock forward an hour |
| F | FPS counter |
| Esc | Menu |

On touch screens, drag the left half to move and the right half to look. Double-tap to jump.

## Tech

This is a static site with no build step. It uses ES modules, with [Three.js](https://threejs.org) r170 loaded from jsDelivr through an import map. Everything you see is generated at runtime from `data/campus.json`: facades, brick and limestone textures, trees, roads and landmarks. The site has no image or model files.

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
- Inspired by the MIT campus simulator. This is an unofficial fan project and is not affiliated with Purdue University.

Code is released under the MIT License.
