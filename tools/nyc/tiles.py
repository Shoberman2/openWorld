"""Step 3: one small file per map tile (zoom 14) with every building of the city in it.

  python tiles.py split            sorts the shapes of step 1 by tile
  python tiles.py make <x_y> ...   writes out/tiles/<x>/<y>.bin.gz  (all: every tile)
  python tiles.py missing all      what the laser scan of 2021 has far above everything that is drawn (PART=0/2 and PART=1/2)
  python tiles.py more             and what of it belongs to a building that stands: more.json, which `make` reads

A file is a line of JSON (counts, strings, the length of each stream) and then streams of small numbers, gzipped. client/src/earth/build/nycTile.ts reads it.
"""
import glob, gzip, json, math, os, pickle, sys
from collections import Counter, defaultdict
import numpy as np, shapely
from shapely import STRtree
from shape import STEP, UNIT, Z, lonlat_units, own_lot, reach
from dress import KIND, css, dress, known
from permits import steps
from scan import Scan

OUT = os.environ.get('NYC_OUT', 'out'); DATA = os.environ.get('NYC_DATA', 'data')
KINDS = list(KIND)
FT = 0.3048

def meters(ty):
    """Meters on the ground per step, at the middle of tile row ty."""
    lat = math.atan(math.sinh(math.pi * (1 - 2 * (ty + 0.5) / 2 ** Z)))
    return 40075016.686 * math.cos(lat) / 2 ** Z / UNIT

def split():
    os.makedirs(f'{OUT}/t', exist_ok=True)
    for p in sorted(glob.glob(f'{OUT}/shape/*.pickle')):
        a = os.path.basename(p)[:-7]
        if os.path.exists(f'{OUT}/t/{a}.done'): continue
        for (x, y), l in pickle.load(open(p, 'rb')).items(): pickle.dump(l, open(f'{OUT}/t/{x}_{y}.{a}', 'wb'), protocol=5)
        open(f'{OUT}/t/{a}.done', 'w').close()

# ------------------------------------------------------------------ what is newer than the survey

def built(polys, ground, elev, faces=()):
    """A building from outlines: [(ring in tile steps, bottom, top, roof rise, shape)], heights in meters above its ground. `faces`: slanted ones, [[lon, lat, height]] in the order that looks out."""
    col, hgt = {}, {}
    C = lambda p: col.setdefault((int(round(p[0])), int(round(p[1]))), len(col))
    H = lambda m: hgt.setdefault(int(round(m / STEP)), len(hgt))
    H(0); walls, roofs, under, tilted, floor = [], [], [], [], []
    for ring, lo, hi, rise, shape in polys:
        r = np.asarray(ring)[:-1] if tuple(ring[0]) == tuple(ring[-1]) else np.asarray(ring)
        if len(r) < 3: continue
        x, y = r[:, 0], r[:, 1]; a = (x * np.roll(y, -1) - np.roll(x, -1) * y).sum()
        if a > 0: r = r[::-1]          # the way round the app's rings run (clockwise from above, with south down)
        ids = []
        for p in r:
            c = C(p)
            if not ids or ids[-1] != c: ids.append(c)
        if ids[0] == ids[-1]: ids.pop()
        if len(ids) < 3: continue
        eaves = hi - rise
        for a, b in zip(ids, ids[1:] + ids[:1]): walls.append((a, b, H(lo), H(eaves)))
        if rise > 0.3:
            m = C(r.mean(0))
            for a, b in zip(ids, ids[1:] + ids[:1]): tilted.append(([(a, H(eaves)), (b, H(eaves)), (m, H(hi))], None))
        else: roofs.append((H(hi), ids))
        (floor.append(ids) if lo < 0.6 else under.append((H(lo), ids)))
    for f in faces:
        f = np.array(f, float); u, v = lonlat_units(f[:, 0], f[:, 1]); a = np.stack([u * 1.0, f[:, 2], v * 1.0], 1); k = meters(v[0] / UNIT); a = (a - a[0]) * (k, 1, k)
        n = np.cross(a[1:-1], a[2:]).sum(0); tilted.append(([(C(p), H(h)) for p, h in zip(zip(u, v), f[:, 2])], (n[0], -n[2], n[1])))
    return dict(base=elev, cols=list(col), hs=list(hgt), walls=walls, roofs=roofs, under=under, tilted=tilted, floor=floor)

def outward(b, M):
    """Which way the steep faces of a building look. (Its slanted roofs all look up, as they should; of its steep faces the survey turns half the
    wrong way.) The outside is where the roof is lower."""
    if not b['tilted']: return
    cs = np.array(b['cols'], float); R, top = [], []
    for h, r in b['roofs']:
        if len(set(r)) > 2: R.append(shapely.Polygon(cs[r])); top.append((b['hs'][h] * STEP, 0, 0, cs[r[0]]))
    for q, o in b['tilted']:
        if o and o[2] >= 0.12 and len({i for i, _ in q}) > 2: R.append(shapely.Polygon(cs[[i for i, _ in q]])); top.append((b['hs'][q[0][1]] * STEP, -o[0] / o[2], o[1] / o[2], cs[q[0][0]]))
    if not R: return
    T = STRtree(shapely.make_valid(np.array(R)))
    def height(p):
        best = -99.0
        for i in T.query(shapely.Point(*p), predicate='intersects'):
            z, e, s, at = top[i]; best = max(best, z + ((p[0] - at[0]) * e + (p[1] - at[1]) * s) * M)
        return best
    for k, (q, o) in enumerate(b['tilted']):
        if not o or abs(o[2]) >= 0.12: continue
        P = cs[[i for i, _ in q]]; u = np.array([o[0], -o[1]]); u /= np.hypot(*u); a = np.array([-u[1], u[0]]); t = P @ a; at = P.mean(0) @ u; vote = 0
        for f in (0.2, 0.5, 0.8):
            p = u * at + a * (t.min() + (t.max() - t.min()) * f); vote += np.sign(round(height(p - u * 0.35 / M) - height(p + u * 0.35 / M), 1))
        if vote < 0: b['tilted'][k] = (q, tuple(-v for v in o))

def once(B):
    """Without the buildings that the survey has twice (its areas overlap at their edges)."""
    G = []
    for b in B:
        cs = np.array(b['cols'], float); r = [shapely.make_valid(shapely.Polygon(cs[q])) for q in (b['floor'] or [q for _, q in b['roofs']]) if len(set(q)) > 2]; G.append(shapely.union_all(r) if r else shapely.Point(*cs[0]))
    if not G: return B
    tree = STRtree(G); drop = set(); i, j = tree.query(np.array(G), predicate='intersects')
    for a, c in zip(i.tolist(), j.tolist()):
        if a >= c or a in drop or c in drop or not G[a].area or not G[c].area: continue
        both = shapely.area(shapely.intersection(G[a], G[c]))
        if both > 0.8 * max(G[a].area, G[c].area): drop.add(c if len(B[c]['walls']) <= len(B[a]['walls']) else a)
    return [b for k, b in enumerate(B) if k not in drop]

_osm = None
def osm():
    """The parts and colors mapped in OpenStreetMap: polygons in tile steps with their tags."""
    global _osm
    if _osm: return _osm
    cache = f'{OUT}/osm.pickle'
    if os.path.exists(cache): _osm = pickle.load(open(cache, 'rb')); return _osm
    P, T, seen = [], [], set()
    for f in sorted(glob.glob(f'{DATA}/osm/parts-*.json')):
        for e in json.load(open(f))['elements']:
            if (e['type'], e['id']) in seen: continue
            seen.add((e['type'], e['id']))
            ways = [e['geometry']] if e['type'] == 'way' else [m['geometry'] for m in e.get('members', []) if m.get('role') == 'outer' and m.get('geometry')]
            for g in ways:
                g = [q for q in g if q]
                if len(g) < 4: continue
                x, y = lonlat_units(np.array([q['lon'] for q in g]), np.array([q['lat'] for q in g]))
                P.append(shapely.Polygon(np.stack([x, y], 1))); T.append(e['tags'])
    Q, U = [], []
    for f in sorted(glob.glob(f'{DATA}/osm/color-*.json')):
        for e in json.load(open(f))['elements']:
            c = e.get('center') or e.get('bounds')
            if not c or 'lat' not in c: continue
            x, y = lonlat_units(np.array([c['lon']]), np.array([c['lat']])); Q.append(shapely.Point(x[0], y[0])); U.append(e['tags'])
    _osm = (np.array(P), T, np.array(Q), U); pickle.dump(_osm, open(cache, 'wb'), protocol=5); return _osm

num = lambda s: float(''.join(c for c in str(s).split(';')[0] if c in '0123456789.') or 0) * (FT if "'" in str(s) or 'ft' in str(s) else 1)

# ------------------------------------------------------------------ a tile

def simplify(b):
    """One wall where the survey has several in a row, all in one plane and of one height."""
    cs = np.array(b['cols'], float); nxt = defaultdict(list); W = b['walls']
    for i, (a, c, lo, hi, fl) in enumerate(W): nxt[(a, lo, hi, fl)].append(i)
    used = [False] * len(W); out = []
    def way(i): d = cs[W[i][1]] - cs[W[i][0]]; return d / (np.hypot(*d) or 1)
    prev = {(W[i][1],) + W[i][2:]: i for i in range(len(W))}
    order = [i for i in range(len(W)) if (W[i][0],) + W[i][2:] not in prev or way(prev[(W[i][0],) + W[i][2:]]) @ way(i) < 0.99998] + list(range(len(W)))
    for i in order:
        if used[i]: continue
        used[i] = True; a, c, lo, hi, fl = W[i]; d = way(i)
        while True:
            n = [j for j in nxt.get((c, lo, hi, fl), []) if not used[j] and way(j) @ d > 0.99998]
            if not n: break
            used[n[0]] = True; c = W[n[0]][1]
            e = cs[c] - cs[a]; d = e / (np.hypot(*e) or 1)
        if a != c: out.append((a, c, lo, hi, fl))
    b['walls'] = out

def varints(a, signed=False):
    a = np.asarray(a, dtype=np.int64)
    if not signed and len(a) and a.min() < 0: raise ValueError('a number below zero')
    if signed: a = (a << 1) ^ (a >> 63)
    if len(a) == 0: return b''
    out = bytearray()
    for v in a.tolist():
        while v > 127: out.append(v & 127 | 128); v >>= 7
        out.append(v)
    return bytes(out)

class Records:
    def __init__(self):
        self.P, self.F, self.L, self.W, self.K, self.Q = pickle.load(open(f'{OUT}/records.pickle', 'rb'))
        self.known, self.addr = known()
        self.famous = set(self.known)
        # Machines on the roofs (cooling towers wider than four feet, as the city maps them): middle, half its length as a step, depth.
        self.machines = defaultdict(list)
        cache = f'{OUT}/cooling.pickle'
        if os.path.exists(cache): self.machines = pickle.load(open(cache, 'rb'))
        else:
            import csv
            rows = [(int(r['bin'] or 0), r['the_geom']) for r in csv.DictReader(open(f'{DATA}/soc/coolall.csv')) if r['bin'].isdigit()]
            g = shapely.from_wkt(np.array([w for _, w in rows])); g = shapely.transform(g, lambda c: np.stack(lonlat_units(c[:, 0], c[:, 1]), 1))
            for (b, _), q in zip(rows, shapely.oriented_envelope(g)):
                if q.geom_type != 'Polygon': continue
                e = np.array(q.exterior.coords); a, c = e[1] - e[0], e[2] - e[1]
                if np.hypot(*a) < np.hypot(*c): a, c = c, a
                self.machines[b].append((e[:4].mean(0), a / 2, np.hypot(*c)))
            pickle.dump(self.machines, open(cache, 'wb'), protocol=5)
        # The city with its water, to know what in a tile lies outside it.
        f = [shapely.geometry.shape(q['geometry']) for q in json.load(open(f'{DATA}/soc/boro-water.geojson'))['features']]
        self.city = shapely.simplify(shapely.transform(shapely.union_all(f), lambda c: np.stack(lonlat_units(c[:, 0], c[:, 1]), 1)), 60); shapely.prepare(self.city)
        self.new = pickle.load(open(f'{OUT}/new.pickle', 'rb')); self.gone = pickle.load(open(f'{OUT}/gone.pickle', 'rb'))
        f = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'towers.json'); self.drawn = json.load(open(f)) if os.path.exists(f) else {}
        # Parts of buildings that neither the survey nor a list has and the scan does (more.json, made by `python tiles.py missing all` and `more`).
        f = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'more.json'); self.more = defaultdict(list)
        for q in json.load(open(f)) if os.path.exists(f) else []:
            r = np.array(q['steps'][0]['ring'], float); u, v = lonlat_units(r[:, 0], r[:, 1]); g = shapely.make_valid(shapely.Polygon(np.stack([u, v], 1))); f = self.F.get(q['doitt']) or {}
            rec = {'mappluto_bbl': '', 'base_bbl': '', **f, 'bin': str(q['bin']), 'height_roof': max(p['to'] for p in q['steps']) / FT, 'ground_elevation': q['ground'] / FT, 'construction_year': q['year'], 'steps': q['steps']}
            self.more[(int(g.centroid.x // UNIT), int(g.centroid.y // UNIT))].append((q['doitt'], rec, g))
        self.same = pickle.load(open(f'{OUT}/same.pickle', 'rb')); self.scan = Scan() if os.path.isdir(f'{OUT}/scan') else None; self.seen = self.slim = 0; self.plain = []; self.spikes = []; self.find = ''

def lot_now(R, rec):
    """The tax lot of a building; where the permit of a new one is newer than the tax office, with its floors, and not as the house before it."""
    p = own_lot(R.P, rec)
    if not rec.get('floors'): return p
    new = float((p or {}).get('yearbuilt') or 0) >= 2014 and abs(float(p.get('numfloors') or 0) - rec['floors']) <= 2; n = rec['floors']
    return p if new else {**(p or {}), 'numfloors': n, **({'bldgclass': 'D1' if n > 6 else 'C1'} if (p or {}).get('bldgclass', 'V')[:1] in 'ABCVGZK' and not (n <= 6 and (p or {}).get('bldgclass', '')[:1] == 'K') else {})}

def spikes(b, R, M):
    """The survey has a few points far too high (62 Reade Street, six floors, with a needle of 130 meters). Where the scan of 2021 sees
    nothing of it, the roof is as high as on the city's list; and nothing stands that high on a house for one or two families."""
    f = R.F.get(b['doitt']); h = float((f or {}).get('height_roof') or 0) * FT
    if h < 2 or not b['hs'] or max(b['hs']) * STEP < 1.3 * h + 8 or not R.scan: return
    # (The survey counts from the lowest point of the house, the list from the ground around it.)
    h += min(max(float(f['ground_elevation'] or 0) * FT - b['base'], 0), 25)
    cs = np.array(b['cols'], float); lot = own_lot(R.P, f) or {}; kind = (lot.get('bldgclass') or '')[:1]; floors = float(lot.get('numfloors') or 0)
    for up, r in [([q], r) for q, r in b['roofs']] + [([q[1] for q in v], [q[0] for q in v]) for v, _ in b['tilted']]:
        z = max(b['hs'][q] for q in up) * STEP
        if z < 1.3 * h + 8 or len(set(r)) < 3: continue
        g = shapely.make_valid(shapely.Polygon(cs[r])); area = g.area * M * M
        if area < 3: continue
        X, Y = np.meshgrid(*[np.linspace(a, c, 12) for a, c in ((g.bounds[0], g.bounds[2]), (g.bounds[1], g.bounds[3]))]); on = shapely.contains_xy(g, X, Y)
        v = R.scan.at(R.scan.feet(np.stack([X[on], Y[on]], 1)), 'b') if on.any() else None; ok = np.isfinite(v) if v is not None else np.zeros(1, bool)
        if ok.mean() >= 0.3: low = max(h, float(np.median(v[ok])) - b['base']); false = low < 0.7 * z
        else: low = h; false = z > max(4.5 * floors, 1.3 * h) + 10 and (kind in ('A', 'B') or kind == 'C' and area < 25 and z > 2 * h + 20)
        if false:
            for q in up: b['hs'][q] = min(b['hs'][q], int(round(low / STEP)))
            R.spikes.append((b['bin'], round(z), round(low)))

# How high they are to the top of the crown, where both the list and the laser only have the roof behind it (or the plans have changed since):
# https://en.wikipedia.org/wiki/List_of_tallest_buildings_in_New_York_City and the Skyscraper Center, December 2026.
CROWNS = {'1090562': 243.8, '1090832': 278.0, '1090274': 299.0, '1036505': 262.1, '1089771': 258.2, '4624423': 250.9, '1090115': 231.0, '3000370': 315.3, '1089698': 240.2, '1091590': 305.0, '3396962': 219.5}
def crowned(ps, rec, h, by_hand):
    """The laser goes through a crown of glass and sees the roof behind it: then the highest part ends where the record says."""
    top = max((p[2] for p in ps), default=0); goal = 0 if not top else CROWNS.get(str(rec['bin'])) or (h if h > 60 and not by_hand and not rec.get('guess') and 1.004 < h / top <= 1.07 else 0)
    return [(r, lo, goal if hi > top - 1.5 else min(hi, goal), min(rise, goal - lo), s) for r, lo, hi, rise, s in ps if lo < goal - 1] if goal else ps

def make(tx, ty, R):
    M = meters(ty)
    B = []
    for p in sorted(glob.glob(f'{OUT}/t/{tx}_{ty}.DA*')):
        for i, b in enumerate(pickle.load(open(p, 'rb'))):
            now = R.same.get((os.path.basename(p), i))
            if now: b['doitt'], b['bin'] = now, int(R.F[now]['bin'] or b['bin'])
            if b['doitt'] not in R.gone: spikes(b, R, M); outward(b, M); B.append(b)
    B = once(B)
    parts, tags, dots, dtags = osm()
    tree = STRtree(parts); dtree = STRtree(dots); bases = (np.array([np.mean(b['cols'], 0) for b in B]), np.array([b['base'] for b in B])) if B else None
    for (doitt, rec, poly) in R.new.get((tx, ty), []) + R.more.get((tx, ty), []):
        h = float(rec['height_roof'] or 0) * FT; year = int(float(rec['construction_year'] or 0)); level = float(rec['ground_elevation'] or 0) * FT
        if level <= 0:          # not on record: the ground around it in the scan, or that of the nearest house
            level = R.scan.around(poly, M) if R.scan else None
            if level is None: level = float(bases[1][np.hypot(*(bases[0] - [poly.centroid.x, poly.centroid.y]).T).argmin()]) if bases else 0.0
        ins = tree.query(poly, predicate='intersects') if h > 12 else []
        ps = []; faces = ()
        for i in ins:
            t = tags[i]
            top = num(t.get('height', 0)) or num(t.get('building:levels', 0)) * 3.3
            if top <= 0 or shapely.area(shapely.intersection(parts[i], poly.buffer(20))) < 0.7 * parts[i].area: continue
            lo = num(t.get('min_height', 0)) or num(t.get('building:min_level', 0)) * 3.3
            if lo >= top: continue
            s = t.get('roof:shape', 'flat'); rise = num(t.get('roof:height', 0)) if s in ('pyramidal', 'dome', 'hipped', 'cone', 'onion', 'round') else 0
            if s in ('pyramidal', 'cone', 'onion', 'dome') and not rise: rise = min(top - lo, 8)
            ps.append((np.array(parts[i].exterior.coords), lo, top, min(rise, top - lo), s))
        cover = shapely.area(shapely.union_all([shapely.Polygon(p[0]).buffer(0) for p in ps])) if ps else 0
        # (A tower that the list still has as the first floors of it: the number of its floors says which of the two is right.)
        most = max((p[2] for p in ps), default=0); lot = lot_now(R, rec) or {}
        finished = most > max(60, 1.4 * h + 8) and float(lot.get('numfloors') or 0) * 2.9 >= 0.5 * most and cover > 0.4 * poly.area
        # (And where the height is only told by the floors, the parts that someone measured or read off a plan are nearer.)
        if rec.get('guess') and cover > 0.4 * poly.area and most > 0.5 * h: finished = True
        # Finished after the scan: drawn from the aerial photo by hand (towers.json).
        hand = {'steps': rec['steps']} if 'steps' in rec else R.drawn.get(str(rec['bin']))
        if hand: ps = [(np.stack(lonlat_units(np.array(q['ring'])[:, 0], np.array(q['ring'])[:, 1]), 1), q['from'], q['to'], 0, 'flat') for q in hand['steps']]; finished = True; faces = hand.get('faces', ())
        good = finished or (cover >= 0.6 * poly.area and 0.75 * h < most < 1.4 * h + 8)
        # Parts that someone drew are cleaner than what the laser saw; where there are none, or a single one, the scan of 2021 has the setbacks.
        # (And where the drawn ones are off by more than eight meters over a quarter of the building.)
        if not hand and R.scan and (not (good and len(ps) > 1) or R.scan.off(ps, poly, level, M) > 0.25):
            # (What stood in 2019 is as high as the laser saw it: some heights on the list are mistakes. Later ones may have been half built.)
            seen = R.scan.shape(poly, level, M, 0 if 0 < year < 2020 else 0.75 * h if rec.get('guess') else h, lot)
            # (It was still going up in May 2021 where it is far below its height on record and its floors ask for that height.)
            # (High above what is on record there: a bridge over it, or a neighbor, like Central Park Tower over the Art Students League.)
            if seen: seen = [q for q in seen if q[2] <= reach(h, float(lot.get('numfloors') or 0), rec.get('filed', 0))] or None
            if seen and max(year, float(lot.get('yearbuilt') or 0)) >= 2017 and max(q[2] for q in seen) < 0.7 * h and h <= float(lot.get('numfloors') or 0) * 3.3 + 3: seen = None
            if seen: ps, good = seen, True; R.seen += 1
        if not good:
            if h > 45: R.plain.append((round(h), round(poly.area * M * M), rec['bin'], rec['construction_year'], lot.get('address', '')))
            ps = [(np.array(g.exterior.coords), 0, h, 0, 'flat') for g in (poly.geoms if poly.geom_type == 'MultiPolygon' else [poly])]
            # (Nobody has drawn it and the laser has not seen it: as slim above its base as its filed floor area says.)
            if rec.get('bulk') and h > 40 and len(ps) == 1: R.slim += 1; ps = [(np.array(g.exterior.coords), lo, hi, 0, 'flat') for g, lo, hi in steps({'tiers': rec['bulk']}, poly, poly)]
        ps = crowned(ps, rec, h, bool(hand)); b = built(ps, 0, 0, faces); b['bin'], b['doitt'], b['fresh'] = int(rec['bin'] or 0), doitt, True; b['level'] = level; b['late'] = year >= 2023       # (the aerial photo is of spring 2024)
        b['rec'] = rec
        if b['cols'] and b['walls']: B.append(b)
        # (A tower of another make on an old base: towers.json has it apart, known.txt under its number and ten million.)
        if hand and hand.get('tower'):
            c = built([(np.stack(lonlat_units(np.array(q['ring'])[:, 0], np.array(q['ring'])[:, 1]), 1), q['from'], q['to'], 0, 'flat') for q in hand['tower']], 0, 0); B.append({**c, **{q: b[q] for q in ('bin', 'doitt', 'fresh', 'level', 'late', 'rec')}, 'style': 10000000 + b['bin']})
    if not B: return None
    ox, oy = tx * UNIT, ty * UNIT
    # Everything in meters above sea level, once, to see who hides whom.
    roofs, top, owner = [], [], []
    for i, b in enumerate(B):
        f = R.F.get(b['doitt'])
        if b.get('fresh'): f = {**(f or {}), **b['rec']}      # (the year, the lot and the height of what stands there now)
        b['f'] = f; b['m'] = M
        g = float((f or {}).get('ground_elevation') or 0) * FT
        if b.get('fresh'): g = b['level']; b['ground'] = 0.0; b['base'] = g; b['z0'] = g
        else: b['ground'] = (g if f and f.get('ground_elevation') else b['base']) ; b['z0'] = b['base']; b['ground'] = min(max(b['ground'], b['base']), b['base'] + 25)
        if b.get('fresh'): b['ground'] = g
        cs = np.array(b['cols'], float); b['cs'] = cs
        for h, ring in b['roofs'] + [(max(q[1] for q in pts), [q[0] for q in pts]) for pts, _ in b['tilted']]:
            if len(set(ring)) < 3: continue
            roofs.append(shapely.Polygon(cs[ring])); top.append(b['z0'] + b['hs'][h] * STEP); owner.append(i)
    roofs = shapely.make_valid(np.array(roofs)); top = np.array(top); owner = np.array(owner); T = STRtree(roofs)
    if R.find: pickle.dump((roofs, top, [(B[i]['doitt'], B[i]['bin'], bool(B[i].get('fresh'))) for i in owner]), open(f'{R.find}/{tx}_{ty}', 'wb'), protocol=5); return None
    wi, wa, wb, lo, hi = [], [], [], [], []
    for i, b in enumerate(B):
        for a, c, l, h in b['walls']: wi.append(i); wa.append(b['cs'][a]); wb.append(b['cs'][c]); lo.append(b['z0'] + b['hs'][l] * STEP); hi.append(b['z0'] + b['hs'][h] * STEP)
    wi = np.array(wi); wa = np.array(wa); wb = np.array(wb); lo = np.array(lo); hi = np.array(hi)
    d = wb - wa; ln = np.hypot(d[:, 0], d[:, 1]) + 1e-9; nrm = np.stack([-d[:, 1], d[:, 0]], 1) / ln[:, None]
    def over(points, own):
        """The highest roof over each point: of its own building or of the others."""
        r = np.full(len(points), -99.0); q = T.query(shapely.points(points), predicate='intersects')
        ok = (owner[q[1]] == wi[q[0]]) == own
        np.maximum.at(r, q[0][ok], top[q[1][ok]]); return r
    # The survey has some walls the wrong way round. The house is on the side where more of the wall has its own roofs beside it. (Behind a
    # parapet the roof is lower than the wall, so "a roof as high as the wall" does not find them: One Penn Plaza was open to the east.)
    def beside(side):
        r = [np.clip(over(wa + d * t + nrm * side * 0.35 / M, True) - lo, 0, hi - lo) for t in (0.15, 0.5, 0.85)]; return np.median(r, 0)
    back, front = beside(-1), beside(1)
    turn = (front > back + 0.4) & ((back > 0.3) | (front > 0.5 * (hi - lo)))
    nrm[turn] *= -1
    low = np.full(len(lo), 1e9); lowo = np.full(len(lo), 1e9)
    for t in (0.15, 0.5, 0.85):
        p = wa + d * t + nrm * 0.35 / M
        a, o = over(p, True), over(p, False); low = np.minimum(low, np.maximum(a, o)); lowo = np.minimum(lowo, o)
    keep = low < hi - 0.12; party = lowo > lo + 2.0; raised = np.maximum(lo, low)
    k = 0; alone = np.ones(len(B), bool); free = np.zeros(len(B)); hid = np.zeros(len(B))
    for i, b in enumerate(B):
        W = []; hx = {v: q for q, v in enumerate(b['hs'])}
        for a, c, l, h in b['walls']:
            if party[k]: hid[i] += ln[k] * M
            free[i] += ln[k] * M
            if keep[k]:
                L = int(round((raised[k] - b['z0']) / STEP))
                if L > b['hs'][l]: l = hx.setdefault(L, len(hx))
                if l == len(b['hs']): b['hs'].append(L)
                W.append((c, a, l, h, int(party[k])) if turn[k] else (a, c, l, h, int(party[k])))
            k += 1
        b['walls'] = W; simplify(b)
    # The records, and what it is made of.
    lots = {}
    for b in B:
        area = [(b['hs'][h] * STEP, shapely.area(shapely.Polygon(b['cs'][r])) * M * M) for h, r in b['roofs'] if len(set(r)) > 2] + [(np.mean([b['hs'][h] for _, h in pts]) * STEP, shapely.area(shapely.Polygon(b['cs'][[i for i, _ in pts]])) * M * M) for pts, out in b['tilted'] if b.get('fresh') and out and out[2] > 0] or [(max(b['hs']) * STEP, 1)]
        area.sort(reverse=True); tot = sum(a for _, a in area); s = 0
        for h, a in area:
            s += a
            if s >= 0.18 * tot: break
        b['h'] = max(2.2, h - (b['ground'] - b['z0'])); b['high'] = max(b['hs']) * STEP - (b['ground'] - b['z0'])
        fl = [shapely.make_valid(shapely.Polygon(b['cs'][r])) for r in (b['floor'] or [r for _, r in b['roofs']]) if len(set(r)) > 2]
        u = shapely.union_all(fl) if fl else shapely.Polygon(b['cs']).convex_hull if len(b['cs']) > 2 else None
        rings = [g for g in (getattr(u, 'geoms', [u]) if u is not None else []) if g.geom_type == 'Polygon' and g.area * M * M > 3]
        rings.sort(key=lambda g: -g.area)
        b['out'] = [shapely.simplify(g, 0.12 / M) for g in rings[:4]]
        b['area'] = sum(g.area for g in rings) * M * M
        bb = shapely.minimum_rotated_rectangle(u) if u is not None and not u.is_empty else None
        e = np.array(bb.exterior.coords) if bb is not None and bb.geom_type == 'Polygon' else np.zeros((3, 2))
        b['width'] = min(np.hypot(*(e[1] - e[0])), np.hypot(*(e[2] - e[1]))) * M
        lot = (b['f'] or {}).get('mappluto_bbl') or ''; b['lot'] = lot if lot in R.P else (b['f'] or {}).get('base_bbl', '')
        if b['h'] * b['area'] > lots.get(b['lot'], (0,))[0]: lots[b['lot']] = (b['h'] * b['area'], b['bin'], b['h'])
    centers = shapely.points([(b['cs'].min(0) + b['cs'].max(0)) / 2 for b in B])
    keepB = []
    for i, b in enumerate(B):
        if not b['out'] or not b['walls']: continue
        c, m = Counter(), Counter()
        hull = b['out'][0]
        for j in tree.query(hull, predicate='intersects'):
            if hull.contains(parts[j].representative_point()):
                v = css(tags[j].get('building:colour'));
                if v is not None: c[v] += parts[j].area * max(1, num(tags[j].get('height', 3)))
                if tags[j].get('building:material'): m[tags[j]['building:material']] += parts[j].area
        for j in dtree.query(hull, predicate='contains'):
            v = css(dtags[j].get('building:colour'))
            if v is not None and not c: c[v] += 1
            if dtags[j].get('building:material') and not m: m[dtags[j]['building:material']] += 1
        p = lot_now(R, b['f']) if b.get('fresh') else R.P.get(b['lot']); addr = (p or {}).get('address', '') or (b['f'] or {}).get('address', '')
        b['alone'] = bool(hid[i] < 0.12 * max(free[i], 1)); b['main'] = lots.get(b['lot'], (0, 0, 0))[2] * 0.92 <= b['h']
        lat = 0; x, y = b['cs'].mean(0) / UNIT
        lon = x / 2 ** Z * 360 - 180; lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / 2 ** Z))))
        manh = 'soho' if 40.716 < lat < 40.7285 and -74.0105 < lon < -73.996 else 'yes' if str(b['bin']).startswith('1') else ''
        mine = R.known.get(b.get('style', b['bin'])) or (R.addr.get(addr) if b['main'] else None)
        b.update(dress(b, b['f'], p, None if (b.get('rec') or {}).get('anew') else R.L.get(b['bin']), R.W.get(b['bin']), (c.most_common(1)[0][0] if c else None, m.most_common(1)[0][0] if m else ''), mine, manh, b['ground']))
        b['famous'] = b['bin'] in R.famous or bool(mine) or 'INDIVIDUAL' in ((p or {}).get('landmark') or '') and b['main']
        b['machines'] = R.machines.get(b['bin'], [])
        b['addr'] = addr; b['name'] = ((b['f'] or {}).get('name') or '').strip(); b['tank'] = b['bin'] in R.K; b['cool'] = 0
        keepB.append(b)
    tile = shapely.box(ox - 2000, oy - 2000, ox + UNIT + 2000, oy + UNIT + 2000); past = shapely.difference(tile, R.city)
    outside = [[int(v) for p in np.array(g.exterior.coords)[:-1] for v in (p[0] - ox, p[1] - oy)] for g in getattr(past, 'geoms', [past]) if g.geom_type == 'Polygon' and g.area > 1e5]
    return pack(keepB, ox, oy, outside)

def missing(tx, ty, R):
    """What the laser saw in 2021 more than eight meters over all that is drawn: [(square meters, how much higher, lon, lat, height above the
    sea, the building under it, its outline)]."""
    from rasterio import features
    from scipy import ndimage
    M = meters(ty); near = [pickle.load(open(f, 'rb')) for a in (-1, 0, 1) for b in (-1, 0, 1) if os.path.exists(f := f'{R.find}/{tx + a}_{ty + b}')]
    roofs, top, B = (np.concatenate([q[0] for q in near]), np.concatenate([q[1] for q in near]), [v for q in near for v in q[2]]) if near else ([], [], [])
    n = int(UNIT * M); k = UNIT / n; ox, oy = tx * UNIT, ty * UNIT; X, Y = np.meshgrid(ox + (np.arange(n) + 0.5) * k, oy + (np.arange(n) + 0.5) * k); P = np.stack([X.ravel(), Y.ravel()], 1); z = np.full(len(P), np.nan); g = z.copy()
    F = R.scan.feet(P); q = np.floor(F / 2500).astype(int)
    for v in {tuple(v) for v in q[::97].tolist()}:
        m = (q[:, 0] == v[0]) & (q[:, 1] == v[1]); a = R.scan.at(F[m], 'b')
        if a is not None: z[m] = a; g[m] = R.scan.at(F[m], 'g')
    if not np.isfinite(z).any(): return []
    z, g = z.reshape(n, n), g.reshape(n, n); way = (k, 0, ox, 0, k, oy); here = shapely.box(ox, oy, ox + UNIT, oy + UNIT); ok = [i for i in np.argsort(top) if shapely.intersects(roofs[i], here)]
    high = features.rasterize(((roofs[i], top[i]) for i in ok), (n, n), fill=-99.0, transform=way, dtype='float32', all_touched=True); who = features.rasterize(((roofs[i], i + 1) for i in ok), (n, n), fill=0, transform=way, dtype='int32', all_touched=True)
    floor = np.where(np.isfinite(g), g, 1e9); floor = ndimage.minimum_filter(floor[::4, ::4], 25).repeat(4, 0).repeat(4, 1)[:n, :n]; high = np.where(high < -90, np.where(floor > 1e8, 0, floor), high)
    over = np.isfinite(z) & (z - high > 8); over = ndimage.binary_opening(ndimage.binary_closing(over, iterations=1), np.ones((7, 7))); L, c = ndimage.label(over); out = []
    for v, box in enumerate(ndimage.find_objects(L), 1):
        w = L[box] == v; m2 = int(w.sum())
        if m2 < 120: continue
        d = float(np.nanmedian((z - high)[box][w])); u = Counter(who[box][w].tolist()).most_common(1)[0]; b = B[u[0] - 1] if u[0] and u[1] > 0.3 * m2 else None; y, x = np.argwhere(w).mean(0) + (box[0].start, box[1].start)
        lon, lat = (ox + x * k) / UNIT / 2 ** Z * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (oy + y * k) / UNIT / 2 ** Z))))
        out.append((m2, round(d), round(lon, 6), round(lat, 6), round(float(np.nanpercentile(z[box][w], 90))), b, features.shapes(w.astype(np.uint8), mask=w, transform=(k, 0, ox + box[1].start * k, 0, k, oy + box[0].start * k)).__next__()[0]))
    return out

def more(R):
    """What `missing` found on buildings that still stand, as flat steps out of the scan: more.json. (Not what stands on nothing that is drawn:
    bridges, and houses that were torn down since.)"""
    out = []; lonlat = lambda c: [[round(x / UNIT / 2 ** Z * 360 - 180, 7), round(math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / UNIT / 2 ** Z)))), 7)] for x, y in c]
    fresh = {d for L in R.new.values() for d, *_ in L}; found = [q for i in (0, 1) for q in pickle.load(open(f'{OUT}/missing-{i}.pickle', 'rb'))]
    for m2, up, lon, lat, top, b, shape in sorted(found, key=lambda q: -q[0] * q[1]):
        if not b or m2 < 150 or m2 * up < 3000 or b[0] in R.gone or (b[0] in fresh and not b[2]): continue
        g = shapely.geometry.shape(shape); M = meters(int(g.centroid.y // UNIT)); g = shapely.simplify(g.buffer(2.5 / M), 1.0 / M); f = R.F.get(b[0]) or {}
        ground = float(f.get('ground_elevation') or 0) * FT or R.scan.around(g, M)
        # (A little more on top of a tower of the survey is its machines, or its slanted crown.)
        if ground is None or up < 25 and top - ground - up > 60: continue
        s = [q for q in R.scan.steps(shapely.Polygon(g.exterior), ground, M) or [] if top - ground - up + 4 < q[2] < top - ground + 10]
        s = [(r, lo if any(abs(hi - lo) < 0.05 for _, _, hi in s) else 0.0, t) for r, lo, t in s]
        if s: s.sort(key=lambda q: q[1]); lot = R.P.get(f.get('mappluto_bbl') or f.get('base_bbl')) or {}; out.append({'doitt': b[0], 'bin': b[1], 'name': lot.get('address', ''), 'ground': round(ground, 1), 'year': int(max(float(f.get('construction_year') or 0), float(lot.get('yearbuilt') or 0))), 'steps': [{'ring': lonlat(r), 'from': round(lo, 1), 'to': round(t, 1)} for r, lo, t in s]}); print(out[-1]['name'], m2, up, [(round(lo), round(t), round(shapely.Polygon(r).area * M * M)) for r, lo, t in s])
    json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'more.json'), 'w'), separators=(',', ':')); print(len(out), 'parts')

def pack(B, ox, oy, outside):
    B.sort(key=lambda b: (int(b['cs'][:, 0].min() - ox) >> 11, int(b['cs'][:, 1].min())))
    s = defaultdict(list); strings, index = [''], {'': 0}
    def S(t):
        if t not in index: index[t] = len(strings); strings.append(t)
        return index[t]
    pb = 0
    for b in B:
        used, cs = {}, b['cs']
        def C(i): return used.setdefault(i, len(used))
        def flat(ring):
            r = [C(i) for q, i in enumerate(ring) if i != ring[q - 1]]
            return r
        x0, y0 = int(cs[:, 0].min()), int(cs[:, 1].min())
        n0 = 0; walls = sorted(b['walls'], key=lambda w: 0)
        gs = int(round((b['ground'] - b['z0']) / STEP))
        W = [(C(a), C(c), l, h, f) for a, c, l, h, f in walls]
        R1 = [(h, flat(r)) for h, r in b['roofs']]; U = [(h, flat(r)) for h, r in b['under']]
        # Slanted faces: their corners run so that the face looks out (see outward(); the slopes of a pointed roof look up).
        TT = []
        for q, out in b['tilted']:
            a = np.array([(cs[i][0] * b['m'], b['hs'][h] * STEP, cs[i][1] * b['m']) for i, h in q]); a -= a[0]; n = np.cross(a[1:-1], a[2:]).sum(0)
            side = n @ np.array([out[0], out[2], -out[1]]) if out else n[1]
            TT.append([(C(i), h) for i, h in (q if side >= 0 else q[::-1])])
        extra = []; outs = []
        for g in b['out']:
            r = np.array(g.exterior.coords)[:-1]; a = (r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1]).sum()
            if a > 0: r = r[::-1]
            o = []
            at = {(int(cs[i][0]), int(cs[i][1])): i for i in range(len(cs))}
            for p in r:
                k = (int(round(p[0])), int(round(p[1])))
                if k in at: o.append(C(at[k]))
                else: extra.append(k); o.append(-len(extra))
            outs.append(o)
        order = sorted(used, key=used.get); pts = [(int(cs[i][0]) - x0, int(cs[i][1]) - y0) for i in order]
        outs = [[len(pts) - 1 - i if i < 0 else i for i in o] for o in outs]; pts += [(k[0] - x0, k[1] - y0) for k in extra]
        s['bin'].append(b['bin'] - pb); pb = b['bin']
        s['x'].append(x0 - ox); s['y'].append(y0 - oy)
        s['ncol'].append(len(pts)); px = py = 0
        for x, y in pts: s['cx'].append(x - px); s['cy'].append(y - py); px, py = x, y
        s['nh'].append(len(b['hs'])); ph = 0
        for h in b['hs']: s['h'].append(h - gs - ph); ph = h - gs
        s['nw'].append(len(W)); pe = 0; pl = ph2 = 0
        for a, c, l, h, f in W: s['wa'].append(a - pe); s['wb'].append(c - a); s['wl'].append(l - pl); s['wh'].append(h - ph2); s['wf'].append(f); pe, pl, ph2 = c, l, h
        for nm, F in (('r', R1), ('u', U)):
            F = [q for q in F if len(q[1]) > 2]; s['n' + nm].append(len(F))
            for h, r in F:
                s[nm + 'h'].append(h); s[nm + 'n'].append(len(r)); q = 0
                for i in r: s[nm + 'c'].append(i - q); q = i
        s['nt'].append(len(TT))
        for t in TT:
            s['tn'].append(len(t)); q = v = 0
            for i, h in t: s['tc'].append(i - q); s['th'].append(h - v); q, v = i, h
        s['no'].append(len(outs))
        for o in outs:
            s['on'].append(len(o)); q = 0
            for i in o: s['oc'].append(i - q); q = i
        s['nm'].append(len(b['machines']))
        for m, u, d in b['machines']: s['mx'].append(int(m[0]) - x0); s['my'].append(int(m[1]) - y0); s['mu'].append(int(u[0])); s['mv'].append(int(u[1])); s['md'].append(int(d))
        s['kind'].append(KINDS.index(b['kind'])); w = b['wall']
        s['wr'].append(w >> 16 & 255); s['wg'].append(w >> 8 & 255); s['wb8'].append(w & 255)
        s['fl'].append(max(1, min(255, round(b['floor'] / 0.025)))); s['gr'].append(max(0, min(255, round(b['streeth'] / 0.05)))); s['bay'].append(max(1, min(255, round(b['bay'] / 0.025))))
        s['bits'].append(b['system'] | b['light'] << 2 | b['tank'] << 3 | b['pitched'] << 4 | b['main'] << 5 | b['alone'] << 6 | b['famous'] << 7)
        s['street'].append(b['street'] | b['cool'] << 3 | (128 if b.get('late') else 0)); s['year'].append(max(0, b['year'] - 1600)); s['floors'].append(b['floors'])
        s['mainh'].append(max(0, round(b['h'] / STEP)))
        s['addr'].append(S(b['addr'])); s['name'].append(S(b['name']))
    u8 = {'wf', 'kind', 'wr', 'wg', 'wb8', 'fl', 'gr', 'bay', 'bits', 'street', 'floors'}
    signed = {'bin', 'x', 'y', 'cx', 'cy', 'h', 'wa', 'wb', 'wl', 'wh', 'rc', 'uc', 'tc', 'th', 'oc', 'mx', 'my', 'mu', 'mv'}
    body, names = b'', []
    for k in sorted(s):
        d = bytes(s[k]) if k in u8 else varints(s[k], k in signed); names.append([k, len(d), len(s[k]), 0 if k in u8 else 2 if k in signed else 1]); body += d
    head = json.dumps(dict(v=1, n=len(B), kinds=KINDS, strings=strings, outside=outside, streams=names), separators=(',', ':')).encode()
    return len(head).to_bytes(4, 'little') + head + body

if __name__ == '__main__':
    if sys.argv[1] == 'split': split(); sys.exit()
    import time
    R = Records()
    if sys.argv[1] == 'more': more(R); sys.exit()
    T = [a.split('_') for a in sys.argv[2:]] if sys.argv[2:] != ['all'] else sorted({os.path.basename(p).split('.')[0] for p in glob.glob(f'{OUT}/t/*_*.DA*')} | {f'{x}_{y}' for x, y in R.new})
    if sys.argv[2:] == ['all']: T = [a.split('_') for a in T]
    part = os.environ.get('PART')                 # "0/2": every second tile, for two at a time
    if part: i, n = map(int, part.split('/')); T = T[i::n]
    if sys.argv[1] == 'missing':
        R.find = f'{OUT}/roofs'; os.makedirs(R.find, exist_ok=True); found = []
        for x, y in T:
            if os.environ.get('AGAIN') or not os.path.exists(f'{R.find}/{x}_{y}'): make(int(x), int(y), R)
        if os.environ.get('ROOFS'): sys.exit()
        for x, y in T: found += missing(int(x), int(y), R)
        pickle.dump(found, open(f"{OUT}/missing-{(part or '0').split('/')[0]}.pickle", 'wb')); print(len(found), 'places'); sys.exit()
    for x, y in T:
        f = f'{OUT}/tiles/{x}/{y}.bin.gz'
        if os.path.exists(f) and not os.environ.get('AGAIN'): continue
        t = time.time(); d = make(int(x), int(y), R)
        if d is None: continue
        os.makedirs(os.path.dirname(f), exist_ok=True); g = gzip.compress(d, 9, mtime=0); open(f + '.tmp', 'wb').write(g); os.rename(f + '.tmp', f)
        print(x, y, 'seen by the scan', R.seen, 'raw', len(d) // 1024, 'KB, packed', len(g) // 1024, 'KB', round(time.time() - t, 1), 's', flush=True)
    for p in sorted(R.plain, key=lambda p: -p[0] * p[1]): print('one block', *p)
