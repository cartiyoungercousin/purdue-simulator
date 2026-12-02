"""Convert raw Overpass JSON into purdue-simulator/data/campus.json.

Coordinate system (matches three.js): x = meters east, z = meters SOUTH,
origin = Purdue Bell Tower footprint centroid. Polygons are flat [x0,z0,x1,z1,...]
with the closing point removed, outer rings counter-clockwise when viewed from
above (+y), i.e. clockwise in (x,z) math terms -- we just normalise to a
consistent winding: signed area in (x,z) > 0.
"""
import json, math, re, pathlib, hashlib

ROOT = pathlib.Path(__file__).resolve().parent
RAW = ROOT / "raw_osm.json"
OUT = ROOT.parent / "data" / "campus.json"

j = json.loads(RAW.read_text(encoding="utf8"))
els = j["elements"]
nodes = {e["id"]: (e["lat"], e["lon"]) for e in els if e["type"] == "node" and "lat" in e}
ways = {e["id"]: e for e in els if e["type"] == "way"}
rels = [e for e in els if e["type"] == "relation"]

# ---------- origin: Bell Tower ----------
bt = next(w for w in ways.values() if (w.get("tags") or {}).get("name") == "Purdue Bell Tower")
pts = [nodes[n] for n in bt["nodes"][:-1]]
LAT0 = sum(p[0] for p in pts) / len(pts)
LON0 = sum(p[1] for p in pts) / len(pts)
KX = 111320.0 * math.cos(math.radians(LAT0))
KZ = 110574.0


def proj(ll):
    return ((ll[1] - LON0) * KX, -(ll[0] - LAT0) * KZ)


def way_pts(w):
    return [proj(nodes[n]) for n in w["nodes"] if n in nodes]


# ---------- geometry helpers ----------
def dp(points, tol):
    if len(points) < 3:
        return points
    (x1, z1), (x2, z2) = points[0], points[-1]
    dx, dz = x2 - x1, z2 - z1
    L = math.hypot(dx, dz) or 1e-9
    imax, dmax = 0, 0
    for i in range(1, len(points) - 1):
        px, pz = points[i]
        d = abs(dz * (px - x1) - dx * (pz - z1)) / L
        if d > dmax:
            imax, dmax = i, d
    if dmax > tol:
        return dp(points[: imax + 1], tol)[:-1] + dp(points[imax:], tol)
    return [points[0], points[-1]]


def area(r):
    a = 0
    for i in range(len(r)):
        x1, z1 = r[i]
        x2, z2 = r[(i + 1) % len(r)]
        a += x1 * z2 - x2 * z1
    return a / 2


def ring(points, tol, positive=True):
    if len(points) > 1 and points[0] == points[-1]:
        points = points[:-1]
    if len(points) < 3:
        return None
    # simplify closed ring: split at farthest point
    s = dp(points + [points[0]], tol)[:-1]
    if len(s) < 3:
        s = points
    a = area(s)
    if abs(a) < 1.0:
        return None
    if (a > 0) != positive:
        s = s[::-1]
    return s


def line(points, tol):
    s = dp(points, tol)
    return s if len(s) >= 2 else None


def flat(r):
    out = []
    for x, z in r:
        out += [round(x, 1), round(z, 1)]
    return out


def centroid(r):
    a = area(r)
    if abs(a) < 1e-6:
        return (sum(p[0] for p in r) / len(r), sum(p[1] for p in r) / len(r))
    cx = cz = 0
    for i in range(len(r)):
        x1, z1 = r[i]
        x2, z2 = r[(i + 1) % len(r)]
        f = x1 * z2 - x2 * z1
        cx += (x1 + x2) * f
        cz += (z1 + z2) * f
    return (cx / (6 * a), cz / (6 * a))


def inside(pt, r):
    x, z = pt
    c = False
    for i in range(len(r)):
        x1, z1 = r[i]
        x2, z2 = r[i - 1]
        if (z1 > z) != (z2 > z) and x < (x2 - x1) * (z - z1) / (z2 - z1 + 1e-12) + x1:
            c = not c
    return c


def main_angle(r):
    """Angle (radians, about +y) of the longest edge -- for aligning models."""
    best, ang = 0, 0
    for i in range(len(r)):
        x1, z1 = r[i]
        x2, z2 = r[(i + 1) % len(r)]
        L = math.hypot(x2 - x1, z2 - z1)
        if L > best:
            best, ang = L, math.atan2(z2 - z1, x2 - x1)
    return round(ang, 4)


def join_rings(way_ids):
    """Assemble closed rings from a list of way ids (multipolygon members)."""
    segs = [list(ways[w]["nodes"]) for w in way_ids if w in ways]
    rings = []
    while segs:
        cur = segs.pop(0)
        changed = True
        while cur[0] != cur[-1] and changed:
            changed = False
            for i, s in enumerate(segs):
                if s[0] == cur[-1]:
                    cur += s[1:]
                elif s[-1] == cur[-1]:
                    cur += s[::-1][1:]
                elif s[-1] == cur[0]:
                    cur = s + cur[1:]
                elif s[0] == cur[0]:
                    cur = s[::-1] + cur[1:]
                else:
                    continue
                segs.pop(i)
                changed = True
                break
        if cur[0] == cur[-1]:
            rings.append([proj(nodes[n]) for n in cur if n in nodes])
    return rings


def polys_of(e, tol):
    """Return list of (outer, [holes]) for a way or multipolygon relation."""
    if e["type"] == "way":
        if e["nodes"][0] != e["nodes"][-1]:
            return []
        r = ring(way_pts(e), tol)
        return [(r, [])] if r else []
    outers = join_rings([m["ref"] for m in e["members"] if m["type"] == "way" and m.get("role") in ("outer", "")])
    inners = join_rings([m["ref"] for m in e["members"] if m["type"] == "way" and m.get("role") == "inner"])
    outers = [ring(o, tol) for o in outers]
    inners = [ring(i, tol, positive=False) for i in inners]
    res = []
    for o in outers:
        if not o:
            continue
        hs = [i for i in inners if i and inside(i[0], o)]
        res.append((o, hs))
    return res


def num(v):
    if v is None:
        return None
    m = re.match(r"\s*([-\d.]+)", str(v).replace(",", "."))
    try:
        return float(m.group(1)) if m else None
    except ValueError:
        return None


def rnd(seed, a, b):
    h = int(hashlib.md5(str(seed).encode()).hexdigest()[:8], 16) / 0xFFFFFFFF
    return a + (b - a) * h


# ---------- landmark names (rendered by hand-made models, not extruded) ----------
LANDMARK_BUILDINGS = {  # regex on building name -> landmark key (footprint-fitted hand models)
    r"^Purdue Bell Tower$": "bellTower",
    r"Purdue (Memorial|Student) Union$": "memorialUnion",
    r"^Hovde Hall": "hovde",
    r"^Elliott Hall of Music": "elliott",
    r"^Mackey Arena": "mackey",
    r"^Neil Armstrong Hall": "armstrong",
    r"^University Book Store$": "bookstore",
}
LANDMARK_LOOKUP = {
    "bellTower": r"^Purdue Bell Tower$",
    "memorialUnion": r"Purdue (Memorial|Student) Union",
    "hovde": r"Hovde Hall",
    "elliott": r"Elliott Hall of Music",
    "rossAde": r"Ross.Ade Stadium",
    "purdueMall": r"^Purdue Mall$",
    "mackey": r"Mackey Arena",
    "armstrong": r"Neil Armstrong Hall",
    "engineeringFountain": r"^Engineering Fountain$",
    "loebFountain": r"^Loeb Fountain$",
    "johnPurdueStatue": r"John Purdue Statue",
    "blockP": r"Unfinished Block P",
    "stewart": r"Stewart Center",
    "purdueMemorialFountain": r"John Purdue Memorial Fountain",
}

KIND = {
    "university": "univ", "school": "univ", "college": "univ", "public": "univ", "office": "univ",
    "commercial": "univ", "government": "univ", "hospital": "univ", "civic": "univ", "stadium": "univ",
    "sports_hall": "univ", "stadium": "stadium", "train_station": "univ",
    "house": "house", "detached": "house", "semidetached_house": "house", "terrace": "house",
    "apartments": "apt", "residential": "apt", "dormitory": "dorm", "hotel": "apt",
    "garage": "garage", "garages": "garage", "parking": "parking", "shed": "shed", "roof": "roof",
    "church": "church", "chapel": "church", "retail": "retail", "greenhouse": "greenhouse",
    "industrial": "industrial", "service": "shed", "construction": "univ",
}

buildings, parts = [], []
landmarks = {}


def add_building(e, tags, is_part=False):
    name = tags.get("name")
    for outer, holes in polys_of(e, 0.25):
        kind = KIND.get(tags.get("building") or tags.get("building:part"), "univ")
        if tags.get("amenity") == "parking" or tags.get("building") == "parking":
            kind = "parking"
        h = num(tags.get("height"))
        lv = num(tags.get("building:levels"))
        mh = num(tags.get("min_height")) or 0
        mlv = num(tags.get("building:min_level"))
        if mlv and not mh:
            mh = mlv * 3.5
        a = abs(area(outer))
        if h is None:
            if lv:
                per = 3.2 if kind in ("house", "apt", "dorm") else 4.0
                h = lv * per + (1.0 if kind != "roof" else 0)
            else:
                base = {
                    "house": 7.5, "apt": 12, "dorm": 22, "garage": 3.2, "shed": 3, "roof": 5,
                    "church": 14, "retail": 6, "parking": 12, "greenhouse": 5, "industrial": 9,
                }.get(kind)
                if base is None:  # university: bigger footprint -> taller, deterministic jitter
                    base = 12 + min(10, a / 1200) + rnd(e["id"], -2, 4)
                h = base * rnd(str(e["id"]) + "h", 0.9, 1.1) if kind not in ("roof",) else base
        if kind == "roof":
            mh = max(mh, h - 0.6)
        b = {"p": flat(outer), "h": round(h, 1), "k": kind}
        if mh:
            b["mh"] = round(mh, 1)
        if holes:
            b["holes"] = [flat(x) for x in holes]
        if name:
            b["n"] = name
        rs = tags.get("roof:shape")
        if rs and rs != "flat":
            b["roof"] = rs
        col = tags.get("building:colour") or tags.get("building:color")
        if col:
            b["c"] = col
        mat = tags.get("building:material")
        if mat:
            b["m"] = mat
        b["_ring"] = outer
        b["_id"] = e["id"]
        (parts if is_part else buildings).append(b)


for e in list(ways.values()) + rels:
    t = e.get("tags") or {}
    if "building" in t and t["building"] != "no":
        add_building(e, t)
    elif "building:part" in t:
        add_building(e, t, is_part=True)

# drop outlines that are covered by parts (OSM simple-3D-buildings convention)
part_cent = [centroid(p["_ring"]) for p in parts]
keep = []
for b in buildings:
    covered = [c for c in part_cent if inside(c, b["_ring"])]
    if covered and len(covered) >= 1 and abs(area(b["_ring"])) > 50:
        # keep name for labels: attach to largest contained part
        cand = [p for p, c in zip(parts, part_cent) if inside(c, b["_ring"])]
        if b.get("n"):
            big = max(cand, key=lambda p: abs(area(p["_ring"])))
            big.setdefault("n", b["n"])
        continue
    keep.append(b)
buildings = keep + parts

# landmark anchors & pull hand-modelled landmarks out of generic extrusion
for b in buildings:
    n = b.get("n", "")
    for pat, key in LANDMARK_BUILDINGS.items():
        if re.search(pat, n) and key not in landmarks:
            c = centroid(b["_ring"])
            landmarks[key] = {"x": round(c[0], 1), "z": round(c[1], 1), "a": main_angle(b["_ring"]), "p": b["p"], "h": b["h"], "n": n}
            if b.get("holes"):
                landmarks[key]["holes"] = b["holes"]
            b["lm"] = key
            break

# ---------- highways ----------
ROAD_W = {
    "motorway": 14, "trunk": 13, "primary": 12, "secondary": 10.5, "tertiary": 9, "unclassified": 7,
    "residential": 7.5, "service": 5, "living_street": 6, "pedestrian": 6, "primary_link": 7,
    "secondary_link": 7, "tertiary_link": 6.5, "track": 3.5,
    "footway": 2.6, "path": 2.0, "cycleway": 2.6, "steps": 2.4, "bridleway": 2, "corridor": 2,
}
roads = []
for w in ways.values():
    t = w.get("tags") or {}
    hw = t.get("highway")
    if not hw or hw not in ROAD_W:
        continue
    if t.get("area") == "yes" and w["nodes"][0] == w["nodes"][-1]:
        continue  # handled as area
    if t.get("indoor") == "yes" or hw == "corridor" or t.get("level", "0") not in ("0", "", None) and t.get("layer", "0").startswith("-"):
        continue
    if t.get("tunnel") in ("yes", "building_passage") and hw in ("footway", "corridor"):
        continue
    p = line(way_pts(w), 0.4)
    if not p:
        continue
    width = num(t.get("width")) or ROAD_W[hw]
    lanes = num(t.get("lanes"))
    if lanes and hw in ("primary", "secondary", "tertiary", "residential", "unclassified"):
        width = max(width, lanes * 3.4)
    r = {"t": hw, "w": round(width, 1), "p": flat(p)}
    if t.get("name"):
        r["n"] = t["name"]
    if t.get("bridge") == "yes":
        r["br"] = 1
    if t.get("footway") in ("sidewalk", "crossing"):
        r["fw"] = t["footway"]
    if t.get("oneway") == "yes":
        r["ow"] = 1
    roads.append(r)

# ---------- areas ----------
def area_type(t):
    if t.get("amenity") == "parking" and t.get("parking") not in ("underground", "multi-storey"):
        return "parking"
    if t.get("amenity") == "fountain":
        return "fountain"
    if t.get("highway") == "pedestrian" or (t.get("highway") in ("footway", "service") and t.get("area") == "yes"):
        return "plaza"
    if t.get("place") == "square":
        return "plaza"
    if t.get("leisure") == "swimming_pool":
        return "pool"
    if t.get("leisure") == "pitch":
        return "pitch" if t.get("sport") not in ("tennis", "basketball") else "court"
    if t.get("leisure") == "track":
        return "track"
    if t.get("leisure") in ("park", "garden", "common", "golf_course", "recreation_ground", "playground"):
        return "park"
    if t.get("natural") in ("water",) or t.get("landuse") in ("reservoir", "basin"):
        return "water"
    if t.get("natural") in ("wood", "scrub") or t.get("landuse") == "forest":
        return "wood"
    if t.get("natural") in ("sand", "beach"):
        return "sand"
    if t.get("landuse") in ("grass", "meadow", "village_green", "recreation_ground") or t.get("natural") in ("grassland", "heath"):
        return "grass"
    if t.get("landuse") in ("construction", "brownfield"):
        return "dirt"
    if t.get("landuse") in ("residential", "retail", "commercial", "religious", "education", "institutional"):
        return "lot"
    if t.get("man_made") == "courtyard":
        return "plaza"
    if t.get("amenity") in ("university", "school", "college"):
        return "lot"
    return None


areas = []
for e in list(ways.values()) + rels:
    t = e.get("tags") or {}
    if "building" in t or "building:part" in t:
        continue
    at = area_type(t)
    if not at:
        continue
    if e["type"] == "relation" and t.get("type") != "multipolygon":
        continue
    for outer, holes in polys_of(e, 0.4):
        a = {"t": at, "p": flat(outer)}
        if holes:
            a["holes"] = [flat(x) for x in holes]
        if t.get("name"):
            a["n"] = t["name"]
        a["_a"] = abs(area(outer))
        areas.append(a)
# big areas first so small ones draw on top
areas.sort(key=lambda a: -a["_a"])
for a in areas:
    del a["_a"]

# ---------- rails / water lines ----------
rails = []
streams = []
for w in ways.values():
    t = w.get("tags") or {}
    if t.get("railway") in ("rail", "light_rail", "disused", "abandoned") and t.get("railway") == "rail":
        p = line(way_pts(w), 0.5)
        if p:
            rails.append(flat(p))
    if t.get("waterway") in ("stream", "river", "canal", "ditch"):
        p = line(way_pts(w), 0.5)
        if p:
            streams.append(flat(p))

# ---------- point features ----------
trees, lamps, benches, signals, bins = [], [], [], [], []
pois = []
for e in els:
    if e["type"] != "node" or "tags" not in e:
        continue
    t = e["tags"]
    x, z = proj((e["lat"], e["lon"]))
    x, z = round(x, 1), round(z, 1)
    if t.get("natural") == "tree":
        trees += [x, z]
    elif t.get("highway") == "street_lamp":
        lamps += [x, z]
    elif t.get("highway") == "traffic_signals":
        signals += [x, z]
    elif t.get("amenity") == "bench":
        benches += [x, z]
    elif t.get("amenity") == "waste_basket":
        bins += [x, z]
    if t.get("name") and (t.get("tourism") or t.get("historic") or t.get("amenity") == "fountain" or t.get("man_made")):
        pois.append({"n": t["name"], "x": x, "z": z, "t": t.get("tourism") or t.get("historic") or t.get("amenity") or t.get("man_made")})

# named fountain/artwork ways
for w in ways.values():
    t = w.get("tags") or {}
    if t.get("name") and (t.get("amenity") == "fountain" or t.get("tourism") == "artwork" or t.get("leisure") in ("stadium", "park")) and "building" not in t and w["nodes"][0] == w["nodes"][-1]:
        r = ring(way_pts(w), 0.2)
        if r:
            c = centroid(r)
            pois.append({"n": t["name"], "x": round(c[0], 1), "z": round(c[1], 1), "t": t.get("amenity") or "artwork", "p": flat(r)})

# landmark anchors for everything else (search buildings and POIs)
named = [(b.get("n", ""), b) for b in buildings] + [(p["n"], p) for p in pois]
for key, pat in LANDMARK_LOOKUP.items():
    if key in landmarks:
        continue
    for n, obj in named:
        if n and re.search(pat, n):
            if "_ring" in obj:
                c = centroid(obj["_ring"])
                landmarks[key] = {"x": round(c[0], 1), "z": round(c[1], 1), "a": main_angle(obj["_ring"]), "p": obj["p"], "h": obj["h"], "n": n}
            else:
                lm = {"x": obj["x"], "z": obj["z"], "n": n}
                if "p" in obj:
                    lm["p"] = obj["p"]
                landmarks[key] = lm
            break

# stadium stands inside Ross-Ade are replaced by the hand-made bowl
if "rossAde" in landmarks and "p" in landmarks["rossAde"]:
    rp = landmarks["rossAde"]["p"]
    rr = list(zip(rp[0::2], rp[1::2]))
    for b in buildings:
        if b["k"] == "stadium" and inside(centroid(b["_ring"]), rr):
            b["lm"] = "rossAde"

for b in buildings:
    b.pop("_ring", None)
    b.pop("_id", None)

xs = [v for b in buildings for v in b["p"][0::2]]
zs = [v for b in buildings for v in b["p"][1::2]]
out = {
    "origin": {"lat": round(LAT0, 7), "lon": round(LON0, 7)},
    "bounds": [round(min(xs)), round(min(zs)), round(max(xs)), round(max(zs))],
    "landmarks": landmarks,
    "buildings": buildings,
    "roads": roads,
    "areas": areas,
    "rails": rails,
    "streams": streams,
    "trees": trees,
    "lamps": lamps,
    "benches": benches,
    "signals": signals,
    "bins": bins,
    "pois": pois,
}
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(out, separators=(",", ":")), encoding="utf8")
print("origin", LAT0, LON0)
print("buildings", len(buildings), "roads", len(roads), "areas", len(areas), "trees", len(trees) // 2,
      "lamps", len(lamps) // 2, "pois", len(pois), "rails", len(rails))
print("landmarks", {k: (v["x"], v["z"], v.get("n")) for k, v in landmarks.items()})
print("bounds", out["bounds"], "size KB", OUT.stat().st_size // 1024)
