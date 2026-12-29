"""Step 4: one more small file per tile, with what is on the ground: curbs, sidewalks and medians as the city has measured them, the width and
lanes of every street, what covers the ground elsewhere (cover.py), every tree of the parks department with its kind, the width of its trunk and (where scan.py has looked) its height and crown, and what stands on the sidewalks: hydrants,
bus shelters, baskets, newsstands, kiosks, benches, bicycle racks, subway entrances and mailboxes, with the signals and crosswalks from the map.

  python ways.py prepare      reads the records once
  python ways.py things       reads what stands on the sidewalks
  python ways.py rails        reads the outlines of stations, subway grates and entrances
  python ways.py make <x_y> ... | all      writes out/ways/<x>/<y>.bin.gz

The same kind of file as in step 3 (tiles.py: a JSON head and streams). client/src/earth/build/nycWays.ts reads it.
"""
import csv, gzip, json, math, os, pickle, re, sys, glob
from collections import defaultdict, Counter
import numpy as np, shapely
from shape import UNIT, Z, lonlat_units
from tiles import OUT, DATA, meters, varints
from scan import Scan

# How the app draws a tree: by its habit. Genus -> kind
KINDS = ['round', 'spreading', 'vase', 'oval', 'small', 'columnar', 'conifer', 'weeping', 'airy']
HABIT = dict(Platanus='spreading', Quercus='round', Acer='round', Gleditsia='airy', Tilia='oval', Prunus='small', Pyrus='oval', Zelkova='vase', Ulmus='vase', Ginkgo='airy', Styphnolobium='round',
  Fraxinus='oval', Liquidambar='oval', Carpinus='columnar', Malus='small', Celtis='round', Cercis='small', Syringa='small', Gymnocladus='airy', Pinus='conifer', Morus='round', Crataegus='small', Koelreuteria='small',
  Cornus='small', Robinia='airy', Metasequoia='conifer', Amelanchier='small', Juniperus='conifer', Betula='airy', Maackia='small', Taxodium='conifer', Ailanthus='airy', Eucommia='round', Liriodendron='oval',
  Aesculus='round', Magnolia='small', Populus='columnar', Picea='conifer', Fagus='spreading', Thuja='conifer', Lagerstroemia='small', Catalpa='round', Ilex='conifer', Salix='weeping', Chamaecyparis='conifer',
  Cedrus='conifer', Cryptomeria='conifer', Tsuga='conifer', Abies='conifer', Pseudotsuga='conifer', Larix='conifer', Taxus='conifer')
GENERA = []

def by_tile(items):
    T = defaultdict(list)
    for (x, y), v in items: T[(int(x // UNIT), int(y // UNIT))].append(v)
    return dict(T)

def prepare():
    # Trees.
    X, Y, D, G = [], [], [], []
    for r in csv.DictReader(open(f'{DATA}/soc/trees.csv')):
        m = re.match(r'POINT\(([-\d.]+) ([-\d.]+)\)', r['geometry'])
        if not m or r['tpcondition'] == 'Dead': continue
        X.append(float(m[1])); Y.append(float(m[2])); D.append(min(80, float(r['dbh'] or 4))); G.append(r['genusspecies'].split(' - ')[0].split(' ')[0] or 'Unknown')
    x, y = lonlat_units(np.array(X), np.array(Y)); names = [g for g, _ in Counter(G).most_common()]
    at = {g: i for i, g in enumerate(names)}
    T = by_tile(((a, b), (int(a), int(b), round(d), at[g])) for a, b, d, g in zip(x, y, D, G))
    pickle.dump((names, T), open(f'{OUT}/trees.pickle', 'wb'), protocol=5); print('trees', len(X), 'kinds', len(names))
    # Streets: width from curb to curb in feet, lanes.
    S = []
    for q in json.load(open(f'{DATA}/soc/center.geojson'))['features']:
        p, g = q['properties'], q['geometry']
        if not g or p['rw_type'] not in ('1', '2', '3', '4', '9', '13'): continue     # streets, highways, bridges, tunnels, ramps, u-turns
        w = float(p['streetwidth'] or 0)
        if w <= 0: continue
        for l in (g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]):
            a = np.array(l); u, v = lonlat_units(a[:, 0], a[:, 1])
            S.append(((u.mean(), v.mean()), (np.stack([u, v], 1).round().astype(int), w, int(p['number_travel_lanes'] or 0), int(p['number_park_lanes'] or 0), {'TW': 0, 'FT': 1, 'TF': 2}.get(p['trafdir'], 3), int(p['rw_type']), (p['full_street_name'] or '').strip(), int(p['bike_lane'] or 0))))
    pickle.dump(by_tile(S), open(f'{OUT}/center.pickle', 'wb'), protocol=5); print('streets', len(S))
    # Ground: polygons by kind.
    P = []
    for kind, f in enumerate(['roadbed', 'sidewalk', 'median', 'plaza']):
        n = 0
        for path in sorted(glob.glob(f'{DATA}/soc/{f}-*.csv')):
            for r in csv.DictReader(open(path)):
                if r.get('status', '') in ('Demolition', 'Deleted'): continue
                g = shapely.from_wkt(r['the_geom']); n += 1
                g = shapely.transform(g, lambda c: np.stack(lonlat_units(c[:, 0], c[:, 1]), 1))
                sub = int(r.get('sub_code') or 0) % 1000 // 10
                for q in getattr(g, 'geoms', [g]):
                    if q.geom_type == 'Polygon' and q.area > 40: P.append((kind, sub, q))
        print(f, n, flush=True)
    pickle.dump(P, open(f'{OUT}/ground.pickle', 'wb'), protocol=5)

# What stands on a sidewalk (THINGS in client/src/earth/build/nycWays.ts has the same list).
THINGS = ['hydrant', 'shelter', 'basket', 'newsstand', 'kiosk', 'bench', 'rack', 'subway', 'mailbox', 'signal', 'crossing', 'lamp']

def things():
    X, Y, K = [], [], []
    def add(kind, lat, lon, sub=0):
        try: la, lo = float(lat), float(lon)
        except ValueError: return
        if 40.4 < la < 41 and -74.3 < lo < -73.6: X.append(lo); Y.append(la); K.append((THINGS.index(kind), sub))
    rows = lambda f: csv.reader(open(f'{DATA}/soc/{f}.csv')) if os.path.exists(f'{DATA}/soc/{f}.csv') else csv.reader(open(f'{DATA}/things/{f}.csv'))
    for f, kind in [('hydrant', 'hydrant'), ('shelter', 'shelter'), ('newsstand', 'newsstand')]:
        for r in rows(f): add(kind, *r[:2])
    # The tall ones of the new kind (Link5G) are 1.
    for r in rows('link'):
        if r[2].lower().startswith('link'): add('kiosk', r[0], r[1], int('5G' in r[2]))
    # Wire baskets, the new Better Bin (1), closed ones (2).
    for r in rows('basket'): add('basket', r[0], r[1], 1 if 'Better' in r[2] or 'PSR' in r[2] else 2 if 'High-end' in r[2] or 'Compactor' in r[2] else 0)
    for r in rows('seat'):
        if 'LEANING' not in r[2]: add('bench', r[0], r[1], int('BACKLESS' in r[2]))
    for r in rows('rack'):
        m = re.match(r'POINT \(([-\d.]+) ([-\d.]+)\)', r[0])
        if m: add('rack', m[2], m[1])
    for f, kind in [('subway', 'subway'), ('mail', 'mailbox'), ('signal', 'signal'), ('crossing', 'crossing')]:
        for e in json.load(open(f'{DATA}/osm/{f}.json'))['elements']:
            t = e.get('tags') or {}; m = t.get('crossing:markings', ''); c = t.get('crossing', '')
            if kind == 'subway' and t.get('entrance') == 'exit_only': continue
            # Crossings: 0 no paint, 1 broad bars, 2 two lines, 3 bars between two lines.
            bare = m == 'no' or c in ('unmarked', 'no') or (not m and c not in ('marked', 'zebra', 'traffic_signals', 'uncontrolled'))
            add(kind, e['lat'], e['lon'], 0 if kind != 'crossing' or bare else 2 if m in ('lines', 'dashes', 'dots') else 3 if m.startswith('ladder') else 1)
    # Lamp posts: those on the city's list of poles offered to phone companies, and those on the map. (Of all others nobody publishes where they are.)
    posts = set()
    for la, lo in [(float(r[0]), float(r[1])) for r in list(rows('pole'))[1:] if r[2] == 'CITY' and r[0]] + [(e['lat'], e['lon']) for e in json.load(open(f'{DATA}/osm/lamp.json'))['elements'] if 'lat' in e]:
        at = (round(la * 111320 / 5), round(lo * 84390 / 5))
        if not any((at[0] + i, at[1] + j) in posts for i in (-1, 0, 1) for j in (-1, 0, 1)): posts.add(at); add('lamp', la, lo)
    x, y = lonlat_units(np.array(X), np.array(Y))
    pickle.dump(by_tile(((a, b), (int(a), int(b), *k)) for a, b, k in zip(x, y, K)), open(f'{OUT}/things.pickle', 'wb'), protocol=5)
    print('things', {THINGS[k]: n for k, n in sorted(Counter(k for k, _ in K).items())})

def rails():
    P = []
    for r in csv.DictReader(open(f'{DATA}/soc/railstruct.csv')):
        kind = {'2140': 4, '2470': 5, '2485': 6, '2160': 7}.get(r['feat_code'])
        if kind is None or r['status'] in ('Demolition', 'Deleted'): continue
        g = shapely.transform(shapely.from_wkt(r['the_geom']), lambda c: np.stack(lonlat_units(c[:, 0], c[:, 1]), 1))
        P += [(kind, int(r['sub_code'] or 0) % 1000 // 10, q) for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Polygon' and q.area > 40]
    pickle.dump(P, open(f'{OUT}/rails.pickle', 'wb'), protocol=5); print('stations, grates and entrances', Counter(k for k, _, _ in P))

def write(s, u8, signed, **head):
    """The streams `s` behind a head of JSON (as in tiles.py)."""
    body, names = b'', []
    for k in sorted(s):
        d = bytes(s[k]) if k in u8 else varints(s[k], k in signed); names.append([k, len(d), len(s[k]), 0 if k in u8 else 2 if k in signed else 1]); body += d
    h = json.dumps(dict(v=1, **head, streams=names), separators=(',', ':')).encode()
    return len(h).to_bytes(4, 'little') + h + body

class Records:
    def __init__(self):
        self.names, self.trees = pickle.load(open(f'{OUT}/trees.pickle', 'rb')); self.center = pickle.load(open(f'{OUT}/center.pickle', 'rb'))
        self.scan = Scan() if os.path.isdir(f'{OUT}/scan') else None
        self.things = pickle.load(open(f'{OUT}/things.pickle', 'rb'))
        G = pickle.load(open(f'{OUT}/ground.pickle', 'rb')) + pickle.load(open(f'{OUT}/rails.pickle', 'rb')); self.kind = np.array([k for k, _, _ in G]); self.sub = np.array([b for _, b, _ in G]); self.poly = np.array([q for _, _, q in G]); self.tree = shapely.STRtree(self.poly)

# Where a monument stands and the parks department's list (or the crowns seen from the air) has a tree: latitude, longitude, meters around.
MONUMENTS = [(40.850255, -73.946963, 5), (40.691789, -73.975532, 9), (40.672990, -73.969903, 9), (40.743531, -73.844365, 42), (40.743947, -73.844965, 16)]
# ... and what is paved around one though the island it stands on is on record as a single lawn: middle, half its length and width (m), turn (degrees clockwise).
PAVED = [(40.672990, -73.969903, 18, 13, -8.87)]
def clear(x, y, M): return all(math.hypot(x - a, y - b) * M > r for (a, b), r in zip(SPOTS, (m[2] for m in MONUMENTS)))
SPOTS = [tuple(np.asarray(lonlat_units(np.array([o]), np.array([a]))).ravel()) for a, o, _ in MONUMENTS]

def make(tx, ty, R):
    ox, oy, M = tx * UNIT, ty * UNIT, meters(ty); s = defaultdict(list); strings, index = [], {}
    def S(t):
        if t not in index: index[t] = len(strings); strings.append(t)
        return index[t]
    # Trees, along rows so that the steps stay small.
    T = sorted((t for t in R.trees.get((tx, ty), []) if clear(t[0], t[1], M)), key=lambda t: ((t[1] - oy) >> 9, t[0])); px = py = 0
    C = np.load(f) if os.path.exists(f := f'{OUT}/cover/{tx}_{ty}.npz') else None; U = C['trees'][np.lexsort((C['trees'][:, 0], C['trees'][:, 1] >> 9))] if C is not None else np.zeros((0, 3), int)
    if len(U): U = U[[clear(x + ox, y + oy, M) for x, y, _ in U]]
    # How tall and how wide, where the laser scan saw them (half meters; 0: from the trunk).
    places = np.concatenate([np.array([(t[0], t[1]) for t in T], float).reshape(-1, 2), U[:, :2] + (ox, oy)]); tall, wide = R.scan.crowns(places) if R.scan and len(places) else (np.zeros(len(places)), np.zeros(len(places)))
    # (A thin trunk under a tall crown stands under another tree, or against a wall.)
    most = np.array([4 + 1.5 * (3 + 17 * (1 - math.exp(-max(2, t[2]) / 15))) for t in T] + [99.0] * len(U)); far = tall > most; tall, wide = np.where(far, 0, tall), np.where(far, 0, wide)
    tall, wide = [np.minimum(255, np.round(v * 2)).astype(int).tolist() for v in (tall, wide)]; s['th'].extend(tall[:len(T)]); s['tw'].extend(wide[:len(T)]); s['uh'].extend(tall[len(T):])
    for x, y, d, g in T:
        s['tx'].append(x - ox - px); s['ty'].append(y - oy - py); px, py = x - ox, y - oy
        s['td'].append(d); s['tk'].append(KINDS.index(HABIT.get(R.names[g], 'round'))); s['tg'].append(S(R.names[g]))
    px = py = 0
    for x, y, k, b in sorted(R.things.get((tx, ty), []), key=lambda t: (t[2], (t[1] - oy) >> 9, t[0])):
        s['px'].append(x - ox - px); s['py'].append(y - oy - py); s['pk'].append(k); s['ps'].append(b); px, py = x - ox, y - oy
    # The ground between the streets, as runs of dots of one kind (row after row), and the crowns that belong to no tree on record.
    if C is not None:
        g = C['ground'].ravel(); at = np.flatnonzero(np.diff(g)) + 1; at = np.concatenate([[0], at, [len(g)]])
        s['vn'].extend(np.diff(at).tolist()); s['vk'].extend(g[at[:-1]].tolist())
        px = py = 0
        for x, y, r in U.tolist(): s['ux'].append((x >> 2) - px); s['uy'].append((y >> 2) - py); s['ur'].append(min(255, r)); px, py = x >> 2, y >> 2
    # The middle of every street that comes near, with its width in tenths of a foot.
    for i in range(-1, 2):
        for j in range(-1, 2):
            for pts, w, lanes, park, way, kind, name, bike in R.center.get((tx + i, ty + j), []):
                if (i or j) and (pts[:, 0].max() < ox - 600 or pts[:, 0].min() > ox + UNIT + 600 or pts[:, 1].max() < oy - 600 or pts[:, 1].min() > oy + UNIT + 600): continue
                s['cn'].append(len(pts)); s['cw'].append(round(w * 10)); s['cl'].append(min(9, lanes)); s['cp'].append(min(9, park)); s['cd'].append(way); s['cr'].append(kind); s['cs'].append(S(name)); s['cb'].append(min(9, bike)); q = r = 0
                for x, y in pts - [ox, oy]: s['cx'].append(int(x - q)); s['cy'].append(int(y - r)); q, r = int(x), int(y)
    # The ground, each tile its own part of it.
    box = shapely.box(ox, oy, ox + UNIT, oy + UNIT)
    for i in sorted(R.tree.query(box, predicate='intersects')):
        g = shapely.simplify(R.poly[i], 0.12 / M)
        if not box.contains(g): g = shapely.intersection(shapely.make_valid(g), box)
        for q in getattr(g, 'geoms', [g]):
            if q.geom_type != 'Polygon' or q.area * M * M < 0.8: continue
            # A grate or an entrance belongs to the tile its middle is in, and stays whole.
            if R.kind[i] in (5, 6):
                if not box.contains(R.poly[i].centroid): continue
                q = shapely.simplify(R.poly[i], 0.12 / M)
            q = shapely.set_precision(q, 1)
            for q in getattr(q, 'geoms', [q]):
                if q.geom_type != 'Polygon' or q.is_empty: continue
                rings = [q.exterior, *[h for h in q.interiors if shapely.area(shapely.Polygon(h)) * M * M > 0.5]]
                s['gk'].append(int(R.kind[i])); s['gs'].append(int(R.sub[i])); s['gr'].append(len(rings))
                a = b = 0
                for ring in rings:
                    c = np.array(ring.coords)[:-1].astype(int) - [ox, oy]; s['gn'].append(len(c))
                    for x, y in c: s['gx'].append(int(x - a)); s['gy'].append(int(y - b)); a, b = int(x), int(y)
    for la, lo, long, wide, turn in PAVED:
        x, y = (float(np.ravel(v)[0]) for v in lonlat_units(np.array([lo]), np.array([la])))
        if not (ox < x < ox + UNIT and oy < y < oy + UNIT): continue
        t, w = math.radians(turn), np.linspace(0, 2 * math.pi, 33)[:-1]; u, v = np.cos(w) * long / M, np.sin(w) * wide / M; c = np.round(np.c_[x - ox + u * math.cos(t) - v * math.sin(t), y - oy + u * math.sin(t) + v * math.cos(t)]).astype(int)
        s['gk'].append(3); s['gs'].append(0); s['gr'].append(1); s['gn'].append(len(c)); a = b = 0
        for x, y in c: s['gx'].append(int(x - a)); s['gy'].append(int(y - b)); a, b = int(x), int(y)
    if not s: return None
    return write(s, {'td', 'tk', 'th', 'tw', 'uh', 'vk', 'ur', 'pk', 'ps', 'cl', 'cp', 'cd', 'cr', 'cb', 'gk', 'gs'}, {'tx', 'ty', 'ux', 'uy', 'px', 'py', 'cx', 'cy', 'gx', 'gy'}, habits=KINDS, strings=strings)

if __name__ == '__main__':
    if sys.argv[1] == 'prepare': csv.field_size_limit(10 ** 9); prepare(); sys.exit()
    if sys.argv[1] == 'things': things(); sys.exit()
    if sys.argv[1] == 'rails': csv.field_size_limit(10 ** 9); rails(); sys.exit()
    import time
    R = Records(); T = [tuple(map(int, a.split('_'))) for a in sys.argv[2:]] if sys.argv[2:] != ['all'] else sorted(set(R.trees) | set(R.center))
    part = os.environ.get('PART')
    if part: i, n = map(int, part.split('/')); T = T[i::n]
    for x, y in T:
        t = time.time(); f = f'{OUT}/ways/{x}/{y}.bin.gz'; d = make(x, y, R)
        if d is None: continue
        os.makedirs(os.path.dirname(f), exist_ok=True); g = gzip.compress(d, 9, mtime=0); open(f + '.tmp', 'wb').write(g); os.rename(f + '.tmp', f)
        print(x, y, 'raw', len(d) // 1024, 'KB, packed', len(g) // 1024, 'KB', round(time.time() - t, 1), 's', flush=True)
