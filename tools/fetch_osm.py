"""Fetch raw OSM data for Purdue's West Lafayette campus from Overpass.

Writes tools/raw_osm.json. Retries with backoff across mirrors.
"""
import json, sys, time, urllib.request, urllib.parse, pathlib

S, W, N, E = 40.4170, -86.9340, 40.4350, -86.9040
BBOX = f"{S},{W},{N},{E}"
QUERY = f"""
[out:json][timeout:180][bbox:{BBOX}];
(
  way["building"];
  relation["building"];
  way["building:part"];
  way["highway"];
  way["leisure"];
  way["landuse"];
  way["natural"];
  way["amenity"];
  way["railway"];
  way["waterway"];
  way["man_made"];
  relation["leisure"];
  relation["landuse"];
  relation["natural"];
  relation["amenity"="parking"];
  node["natural"="tree"];
  node["amenity"~"fountain|bench|bicycle_parking|waste_basket"];
  node["highway"~"street_lamp|traffic_signals"];
  node["man_made"];
  node["tourism"];
  node["historic"];
);
out body;
>;
out skel qt;
"""
MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]

out = pathlib.Path(__file__).with_name("raw_osm.json")
data = urllib.parse.urlencode({"data": QUERY}).encode()
for attempt in range(8):
    url = MIRRORS[attempt % len(MIRRORS)]
    try:
        print("trying", url, flush=True)
        req = urllib.request.Request(url, data=data, headers={"User-Agent": "campus-sim-preprocessor/1.0"})
        with urllib.request.urlopen(req, timeout=240) as r:
            body = r.read()
        j = json.loads(body)
        print("elements:", len(j.get("elements", [])))
        out.write_bytes(body)
        sys.exit(0)
    except Exception as e:
        print("  failed:", e, flush=True)
        time.sleep(min(30, 3 * (attempt + 1)))
sys.exit(1)
