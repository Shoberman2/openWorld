"""Between steps 1 and 2: what was built or torn down after the survey (the city keeps the outlines of all buildings up to date)."""
import json, math, os, pickle, glob, sys, time, urllib.request, urllib.parse
import numpy as np, shapely
from collections import defaultdict
from shape import STEP, UNIT, Z, lonlat_units, own_lot, reach
OUT = os.environ.get('NYC_OUT', 'out'); DATA = os.environ.get('NYC_DATA', 'data')
P, F, *_ = pickle.load(open(f'{OUT}/records.pickle', 'rb'))
import permits
# Some two hundred buildings of the last years are on the city's list without a height: they are as high as their permit says. Where there is
# none, as high as their floors make them, or as OpenStreetMap has them. (By hand: 262 Fifth Avenue, 860 feet, and 989 Sixth Avenue, 789 feet,
# which is on the list as its first floor.)
HEIGHTS = {'1091939': 262.1, '1090627': 240.0}; slips = []; guessed = set(); J = permits.jobs(); filed = permits.by_number(J); on_the_lot = defaultdict(list)
for q in J:
    if q['day'] >= '2014': on_the_lot[q['bbl']].append(q)
E = permits.enlarged(); print('enlarged since 2015', len(E))
# 250 West 96th Street hangs over the two floors of 2549 Broadway with all of its tower, and the Westly over 2465 Broadway: the laser saw it,
# the list has them only beside these houses.
TOWERS = {'1033599': {'height_roof': '213', 'construction_year': '2021', 'floors': 20.0, 'address': '251 WEST 91 STREET'}, '1033694': {'height_roof': '252', 'construction_year': '2022', 'floors': 23.0, 'address': '250 WEST 96 STREET'}}
def new_house(f):
    """Since when there is a new building under this number, where the permits have it and the list does not say so ('': they do not)."""
    q = filed.get(f['bin']); return q['open'][:4] if q and q['open'] >= '2016' and q['asked'] >= '2012' else ''
def permit(f):
    """How high it was filed to be, where a permit of its time is there (0: none)."""
    q = filed.get(f['bin']); y = float(f['construction_year'] or 0)
    if not q: l = P.get(f['mappluto_bbl']); v = (on_the_lot.get(f['mappluto_bbl']) if own_lot(P, f) is l else None) or on_the_lot.get(f['base_bbl']) or []; q = v[0] if len(v) == 1 else None
    return q['h'] if q and (not y or int(q['day'][:4]) >= y - 7) else 0
high = defaultdict(float)
for f in F.values():
    if f['last_status_type'] != 'Demolition': k = f['mappluto_bbl'] or f['base_bbl']; high[k] = max(high[k], float(f['height_roof'] or 0) * 0.3048)
known = 0
for d, f in F.items():
    # (Two to six feet on record and nothing filed: that is what it is, the edge of a playing field. Not a house without a height.)
    if 1.5 < float(f['height_roof'] or 0) <= 6 and not permit(f) and f['bin'] not in HEIGHTS: continue
    if float(f['height_roof'] or 0) > 6 or f['last_status_type'] in ('Demolition', 'Marked for Demolition') or f['feature_code'] not in ('2100', '5100'): continue
    opened = float(f['construction_year'] or 0) < 2014 and new_house(f)
    if float(f['construction_year'] or 0) < 2014 and not opened: continue
    if f['bin'] not in HEIGHTS and permit(f): guessed.add(d); F[d] = {**f, 'height_roof': str(round(permit(f) / 0.3048, 1)), 'construction_year': opened or f['construction_year']}; known += 1; continue
    floors = float((P.get(f['mappluto_bbl'] or f['base_bbl']) or {}).get('numfloors') or 0); h = HEIGHTS.get(f['bin']) or (floors * 3.2 + 1.5 if floors >= 1 else 0)
    # (Where the tower of the lot has its height, this is what lies around its foot.)
    if high[f['mappluto_bbl'] or f['base_bbl']] > 0.5 * h and f['bin'] not in HEIGHTS: h = min(h, 9.0)
    if h: guessed.add(d); F[d] = {**f, 'height_roof': str(round(h / 0.3048, 1)), 'guess': f['bin'] not in HEIGHTS}
for d, f in F.items():
    if f['bin'] in HEIGHTS: F[d] = {**f, 'height_roof': str(round(HEIGHTS[f['bin']] / 0.3048, 1))}
    if f['bin'] in TOWERS: F[d] = {**f, **TOWERS[f['bin']]}
    # (The height above the sea written down for the height of the house: 124 feet for three floors on Kingston Place.)
    l = own_lot(P, f) or {}; h, n = float(f['height_roof'] or 0) * 0.3048, float(l.get('numfloors') or 0)
    if 1 <= n <= 6 and h > 4.6 * n + 8 and (l.get('bldgclass') or ' ')[0] in 'ABCDORS' and abs(float(f['height_roof']) - float(f['ground_elevation'] or 0)) <= 3: F[d] = {**f, 'height_roof': str(round((permit(f) or n * 3.3 + 1) / 0.3048, 1))}; slips.append(f['bin'])
print('the height above the sea for the height of the house', len(slips))
print('without a height on the list', len(guessed), 'of these with a permit', known)
have, tall = set(), {}; bodies = defaultdict(list)
def ground(b):
    cs = np.array(b['cols'], float); rings = [shapely.make_valid(shapely.Polygon(cs[r])) for r in (b['floor'] or [r for _, r in b['roofs']]) if len(set(r)) > 2]
    return shapely.union_all(rings) if rings else None
def lot_of(f): return own_lot(P, f) or {}
def told(f, area):
    """The height that the tax lot's floors ask for, where one new building stands on it and its floors have about the size of this outline."""
    l = lot_of(f); v = on_the_lot.get(l.get('bbl')) or []
    if len(v) == 1 and v[0]['open'] and alone[l['bbl']] == 1: return v[0]['h']
    n = float(l.get('numfloors') or 0); plate = float(l.get('bldgarea') or 0) * 0.0929 / max(n, 1)
    return n * 3.1 + 1 if 2014 <= float(l.get('yearbuilt') or 0) <= 2025 and 4 <= n < 60 and alone[l['bbl']] == 1 and 0.4 * area < plate < 1.7 * area else 0
alone = defaultdict(int)
for f in F.values():
    if f['last_status_type'] != 'Demolition' and f['feature_code'] in ('2100', '5100') and lot_of(f): alone[lot_of(f)['bbl']] += 1
# Heights of the list that are mistakes: finished after the scan, and far from what was filed. Believed where the floors on the tax lot say the
# same, or where nobody says anything else. (Not where two neighbors only have each other's numbers.)
near = defaultdict(list); mistakes = []
for d, f in F.items():
    if f['last_status_type'] != 'Demolition' and float(f['construction_year'] or 0) >= 2020 and float(f['height_roof'] or 0) > 6 and d not in guessed and f['bin'] in filed: near[(f['mappluto_bbl'] or f['base_bbl'])[:6]].append((d, float(f['height_roof']) * 0.3048, permit(f)))
for v in near.values():
    for d, h, p in v:
        if not p or 0.75 < h / p < 1.33 or F[d]['bin'] in HEIGHTS or any(o != d and F[o]['bin'] == F[d]['bin'] and abs(a - p) < 0.2 * p for o, a, _ in v): continue
        if any(o != d and abs(a - p) < 0.12 * p and abs(b - h) < 0.12 * h for o, a, b in v): continue
        l = lot_of(F[d]); n = float(l.get('numfloors') or 0) if alone[l.get('bbl')] == 1 else 0; e = n * 3.2 + 1
        if n and abs(math.log(e / p)) > abs(math.log(e / h)): continue
        # (Lower than the list, and no floors on record to tell: only a finished house of some floors.)
        if not n and p < h and not (filed[F[d]['bin']]['open'] and filed[F[d]['bin']]['floors'] >= 3): continue
        mistakes.append((d, h, p, n)); F[d] = {**F[d], 'height_roof': str(round(p / 0.3048, 1))}
print('heights of the list that are mistakes', len(mistakes)); print(*[f"{F[d]['bin']}: {h:.0f} -> {p:.0f} m, {n:.0f} floors" for d, h, p, n in sorted(mistakes, key=lambda q: -abs(q[1] - q[2]))[:40]], sep='; ')
renewed = 0
for p in glob.glob(f'{OUT}/t/*_*.DA*'):
    m = 40075016.686 * math.cos(math.atan(math.sinh(math.pi * (1 - 2 * (int(os.path.basename(p).split('.')[0].split('_')[1]) + 0.5) / 2 ** Z)))) / 2 ** Z / UNIT
    for b in pickle.load(open(p, 'rb')):
        d = b['doitt']; have.add(d); f = F.get(d)
        if not b['hs']: continue
        tall[d] = max(b['hs']) * STEP
        if f and f['bin'] in E and (u := ground(b)) is not None:
            c = np.array(b['cols'], float); r = sorted((b['hs'][h] * STEP, shapely.Polygon(c[q]).area) for h, q in b['roofs'] + [(max(h for _, h in v), [i for i, _ in v]) for v, _ in b['tilted']] if len(set(q)) > 2); a = np.cumsum([v for _, v in r])
            if len(r): bodies[f['bin']].append((d, u, r[int(np.searchsorted(a, 0.5 * a[-1]))][0], b['base'], tuple(map(int, os.path.basename(p).split('.')[0].split('_'))), m, r[int(np.searchsorted(a, 0.92 * a[-1]))][0]))
        # A house of the survey on a lot whose only building is a new and much taller one: the list has not noticed yet.
        if f and float(f['construction_year'] or 0) < 2014 and float(lot_of(f).get('yearbuilt') or 0) >= 2014:
            u = ground(b); h = told(f, u.area * m * m) if u is not None else 0
            if h > tall[d] + 5 and tall[d] < 0.6 * h: F[d] = {**f, **({} if float(f['height_roof'] or 0) * 0.3048 > 0.6 * h else {'height_roof': str(round(h / 0.3048, 1)), 'guess': True}), 'construction_year': str(int(float(lot_of(f)['yearbuilt'])))}; tall[d] = 0; renewed += 1
print('an old house on the lot of a new one', renewed)
# Half built when the survey was flown, or replaced by something much taller since: the city's list has the height of today. (Believed only
# where the year or the number of floors says the same: some fifty heights in that list are mistakes.)
num = lambda v: float(v or 0)
def meters(ty): return 40075016.686 * math.cos(math.atan(math.sinh(math.pi * (1 - 2 * (ty + 0.5) / 2 ** Z)))) / 2 ** Z / UNIT      # per tile step
def grown(d):
    f = F.get(d)
    if not f or f['last_status_type'] == 'Demolition': return False
    h, was = num(f['height_roof']) * 0.3048, tall.get(d, 0) + 0.01
    if h - was < 8 or h < 1.25 * was: return False
    if new_house(f) and abs(h - filed[f['bin']]['h']) < 0.2 * h: return True
    lot = lot_of(f)
    return max(num(f['construction_year']), num(lot.get('yearbuilt'))) >= 2014 or num(lot.get('numfloors')) * 2.9 >= 0.6 * h
grew = {d for d in have if grown(d)}; print('grown since', len(grew))
for d in grew:
    y = max(num(lot_of(F[d]).get('yearbuilt')), num(new_house(F[d])))
    if num(F[d]['construction_year']) < 2014 <= y: F[d] = {**F[d], 'construction_year': str(int(y))}
# Floors on top of old houses, and houses replaced but for a wall (permits.enlarged). What was finished before the scan of May 2021 has to show in it.
on_top = []; report = defaultdict(int); eyes = None
if os.path.isdir(f'{OUT}/scan'): from scan import Scan; eyes = Scan()
listed = defaultdict(list)
for d, f in F.items():
    if f['bin'] in E and f['last_status_type'] != 'Demolition' and f['feature_code'] in ('2100', '5100'): listed[f['bin']].append(d)
for n, q in E.items():
    v = bodies.get(n, []); size = sorted((o[1].area * o[2] for o in v), reverse=True)
    if v and any(o[0] in grew for o in v): v = []
    if not v:
        # (Not in the survey: it only needs the height of today.)
        d = listed.get(n, [])
        if len(d) == 1 and d[0] not in tall and num(F[d[0]]['height_roof']) * 0.3048 < 0.85 * q['h'] and q['was'] > 0.6 * num(F[d[0]]['height_roof']) * 0.3048: F[d[0]] = {**F[d[0]], 'height_roof': str(round(q['h'] / 0.3048, 1)), 'construction_year': q['open'][:4], 'floors': q['floors']}; report['higher on the list'] += 1
        continue
    if len(size) > 1 and size[1] > 0.4 * size[0]: report['which of several'] += 1; continue
    d, u, now, base, k, m, peak = max(v, key=lambda o: o[1].area * o[2]); h = q['h']; body = u.area * m * m
    if n == '1088749': F[d] = {**F[d], 'height_roof': str(round(h / 0.3048, 1)), 'construction_year': q['open'][:4]}; tall[d] = 0; grew.add(d); continue      # (One Madison Avenue: in towers.json)
    if now > 1.4 * max(q['was'], num(F[d]['height_roof']) * 0.3048 * 0.8) + 3 or body < 30: report['another one'] += 1; continue
    # (A tower with setbacks, or on a broad base: what counts is the top of the tower. The Crown Building got three floors, not sixty meters.)
    tower = peak > 1.3 * now + 4; judged = False
    # (1017602: the library at 455 Fifth Avenue has a pointed roof since 2021, on a permit that says nothing of it.)
    if n != '1017602' and (h < (peak if tower else now) + 2.4 or h < 1.08 * (peak if tower else now)): report['like that already'] += 1; continue
    if q['open'] < '2021-06' and eyes:
        X, Y = np.meshgrid(*[np.linspace(a, b, 16) for a, b in ((u.bounds[0], u.bounds[2]), (u.bounds[1], u.bounds[3]))]); on = shapely.contains_xy(u.buffer(-1 / m), X, Y); z = eyes.at(eyes.feet(np.stack([X[on], Y[on]], 1)), 'b') if on.any() else None
        if z is not None and np.isfinite(z).mean() > 0.4:
            z = z[np.isfinite(z)] - base; top = float(np.percentile(z, 85))
            if top < now + 2.4: report['not in the scan'] += 1; continue
            judged = True; h = min(h, top) if top > 0.8 * h else top; q = {**q, 'added': 0, 'seen': float((z > (now + h) / 2).mean())}
    if not judged:
        # (Not a square foot more asked for: believed where the tax office counts the new floors too. 38 Amherst Street has two floors, not nine.)
        if q.get('flat') and body < 1000 and not (q['more'] >= 2 and num((P.get(q['bbl']) or {}).get('numfloors')) >= q['floors'] - 0.5): report['not a square foot more'] += 1; continue
        # (Some file the height with the stairs and tanks on the roof, before without: 21 meters for one floor more.)
        was = max(q['was'], now)
        if max(was, peak) < 30 and h - was > 6.5 * q['more']: h = was + 4.6 * q['more'] + 1.5; report['less than filed'] += 1
    share = q['added'] / q['more'] / body if q['added'] else q.get('seen', 0.8); share = 1.0 if share > 0.9 else max(share, 0.25)
    if tower or h >= 1.6 * now and h - now >= 5.5: F[d] = {**F[d], 'height_roof': str(round(h / 0.3048, 1)), 'construction_year': q['open'][:4], 'floors': q['floors'], 'address': q['name'], **({'upper': [round(now, 1), round(h, 1), round(share, 3)]} if share < 1 and now > 3 and 'seen' not in q else {})}; tall[d] = 0; grew.add(d); report['rebuilt'] += 1
    else: on_top.append((d, u, now, h, base, k, m, share, q)); report['floors on top'] += 1
print('enlarged:', dict(report))
# And what the laser saw in 2021: where a quarter of a surveyed building is more than eight meters lower than what stands there, another stands
# there now (the list often still has the height of the old one).
def rebuilt(scan):
    out = {}
    for p in sorted(glob.glob(f'{OUT}/t/*_*.DA*')):
        m = meters(int(os.path.basename(p).split('.')[0].split('_')[1]))
        for i, b in enumerate(pickle.load(open(p, 'rb'))):
            if b['doitt'] in grew: continue
            c = np.array(b['cols'], float); lo, hi = c.min(0), c.max(0)
            if (hi - lo).min() * m < 8 or scan.at(scan.feet(((lo + hi) / 2)[None]), 'b') is None: continue
            u = ground(b)
            if u is None or u.area * m * m < 100: continue
            u = u.buffer(-1 / m); n = 14; X, Y = np.meshgrid(np.linspace(lo[0], hi[0], n), np.linspace(lo[1], hi[1], n)); on = shapely.contains_xy(u, X, Y); X, Y = X[on], Y[on]
            if len(X) < 12: continue
            z = scan.at(scan.feet(np.stack([X, Y], 1)), 'b')
            if z is None or np.isfinite(z).mean() < 0.35: continue
            z = z - b['base'] * 1.0; high = np.zeros(len(X)); most = max(b['hs']) * STEP
            if np.nanpercentile(z, 80) < most * 0.6 + 8: continue
            for h, r in b['roofs'] + [(max(h for _, h in q), [i for i, _ in q]) for q, _ in b['tilted']]:
                if len(set(r)) > 2: k = shapely.contains_xy(shapely.make_valid(shapely.Polygon(c[r])), X, Y); high[k] = np.maximum(high[k], b['hs'][h] * STEP)
            ok = np.isfinite(z); up = (z[ok] - high[ok] > 8).mean()
            if up > 0.25: out[b['doitt'] if b['doitt'] in F else (os.path.basename(p), i)] = (round(float(up), 2), round(most), round(float(np.nanpercentile(z, 90))), b['bin'])
    return out
since = {}
if os.path.isdir(f'{OUT}/scan'):
    from scan import Scan
    since = pickle.load(open(f'{OUT}/rebuilt.pickle', 'rb')) if os.environ.get('SINCE') else rebuilt(Scan()); pickle.dump(since, open(f'{OUT}/rebuilt.pickle', 'wb'))
    # (Low houses under a bridge or beside a tower that hangs over them: they stand as surveyed.)
    under = {k for k, v in since.items() if k in F and v[1] > 0.6 * num(F[k]['height_roof']) * 0.3048 and v[2] > reach(num(F[k]['height_roof']) * 0.3048, num(lot_of(F[k]).get('numfloors')), permit(F[k]))}; since = {k: v for k, v in since.items() if k not in under}; print('under a bridge or a neighbor', len(under), *[F[k]['bin'] for k in under]); grew |= {k for k in since if k in F}; print('another building in the scan', len(since))
have -= grew
gone = grew | {d for d in have if d not in F or F[d]['last_status_type'] == 'Demolition'}
miss = [d for d in F if d not in have and float(F[d]['height_roof'] or 0) > 6 and F[d]['last_status_type'] != 'Demolition']      # (those marked as under construction stand as well: the last floors of a tower take the city a while)
# (An outline that is new on the list, still with the height or the year of what stood there before.)
late = 0
for d in miss:
    q = filed.get(F[d]['bin'])
    if not q or q['open'] < '2020' or q['asked'] < '2012' or num(F[d]['construction_year']) >= 2014: continue
    h = num(F[d]['height_roof']) * 0.3048; off = not 0.75 < h / q['h'] < 1.33 or q.get('tiers'); late += bool(off)
    F[d] = {**F[d], 'construction_year': q['open'][:4], **({'height_roof': str(round(q['h'] / 0.3048, 1)), 'tiers': q.get('tiers')} if off else {})}
print('new outlines with the height of what stood there before', late)
if os.environ.get('BORO'): miss = [d for d in miss if F[d]['bin'].startswith(os.environ['BORO'])]   # while the rest is still being made
print('in the survey', len(have), 'no longer there', len(gone), 'not in the survey', len(miss))
G = {}
f = f'{DATA}/soc/newfoot.geojson'
for q in json.load(open(f))['features']: G[int(q['properties']['doitt_id'])] = q['geometry']
rest = [d for d in miss if d not in G]; print('still to fetch', len(rest))
cache = f'{DATA}/soc/newfoot2.json'; found = json.load(open(cache)) if os.path.exists(cache) else {}
rest = [d for d in rest if str(d) not in found]
for i in range(0, len(rest), 200):
    u = 'https://data.cityofnewyork.us/resource/5zhs-2jue.geojson?' + urllib.parse.urlencode({'$select': 'doitt_id,the_geom', '$limit': 1000, '$where': 'doitt_id in(' + ','.join(f"'{d}'" for d in rest[i:i + 200]) + ')'})
    for attempt in range(6):
        try:
            for q in json.load(urllib.request.urlopen(u, timeout=60))['features']: found[q['properties']['doitt_id']] = q['geometry']
            break
        except OSError as e: print(i, e, flush=True); time.sleep(4 * (attempt + 1))
    if i % 2000 == 0: json.dump(found, open(cache, 'w'))
json.dump(found, open(cache, 'w'))
from tiles import num as feet, osm
parts, tags, *_ = osm(); drawn = shapely.STRtree(parts); mapped = first = 0
def on_map(g):
    """How high OpenStreetMap has the building that stands on this outline (0: it does not say)."""
    h = [feet(tags[j].get('height', 0)) or feet(tags[j].get('building:levels', 0)) * 3.2 for j in drawn.query(g, predicate='intersects') if shapely.area(shapely.intersection(parts[j], g)) > 0.7 * parts[j].area]; return max(h, default=0)
T = defaultdict(list); n = 0; sheds = []
def degrees(steps, o, m):
    world = lambda c: np.stack([(c[:, 0] / m + o[0]) / UNIT / 2 ** Z * 360 - 180, np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (c[:, 1] / m + o[1]) / UNIT / 2 ** Z))))], 1)
    return [{'ring': np.round(shapely.get_coordinates(shapely.transform(t, world).exterior), 7).tolist(), 'from': round(a, 1), 'to': round(b, 1)} for t, a, b in steps]
def as_high(g, k, h):
    """Did the laser see something of that height there in 2021? (One of several houses with a single permit.)"""
    if not eyes: return False
    g = shapely.make_valid(g); m = meters(k[1]); X, Y = np.meshgrid(np.linspace(g.bounds[0], g.bounds[2], 12), np.linspace(g.bounds[1], g.bounds[3], 12)); on = shapely.contains_xy(g, X, Y)
    z = eyes.at(eyes.feet(np.stack([X[on], Y[on]], 1)), 'b') if on.any() else None; low = eyes.around(g, m)
    return z is not None and low is not None and np.isfinite(z).any() and np.nanpercentile(z, 80) - low > 0.5 * h
drawn_by_hand = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'towers.json')))
# Playing fields on the list of buildings: Columbia's four at the northern end of Manhattan. (Higher ones are on a roof, and so is what the laser
# saw more than five meters up: a school on West 91st Street.)
pitch = []; f = f'{DATA}/lawns/fields.json'
for e in json.load(open(f))['elements'] if os.path.exists(f) else []:
    if e.get('tags', {}).get('leisure') == 'pitch' and len(e.get('geometry') or []) > 3: v = np.array([(q['lon'], q['lat']) for q in e['geometry']]); pitch.append(shapely.make_valid(shapely.Polygon(np.stack(lonlat_units(v[:, 0], v[:, 1]), 1))))
fields = shapely.STRtree(pitch); played = []
def field(g, k):
    g = shapely.make_valid(g); j = fields.query(g, predicate='intersects') if pitch else []
    return len(j) > 0 and g.area * meters(k) ** 2 > 900 and shapely.area(shapely.intersection(g, shapely.union_all([pitch[i] for i in j]))) > 0.5 * g.area
for d in miss:
    g = G.get(d) or found.get(str(d))
    if not g: continue
    g = shapely.transform(shapely.geometry.shape(g), lambda c: np.stack(lonlat_units(c[:, 0], c[:, 1]), 1))
    if num(F[d]['height_roof']) * 0.3048 < 7.5 and field(g, int(g.centroid.y // UNIT)) and not as_high(g, (0, int(g.centroid.y // UNIT)), 10): played.append(F[d]['bin']); F[d] = {**F[d], 'last_status_type': 'Demolition'}; continue
    if F[d]['bin'] not in HEIGHTS and num(F[d]['construction_year']) >= 2014 and d not in guessed:
        k = meters(int(g.centroid.y // UNIT)); h = told(F[d], g.area * k * k)
        if num(F[d]['height_roof']) * 0.3048 < 0.5 * h and not 0 < permit(F[d]) < 1.5 * num(F[d]['height_roof']) * 0.3048: F[d] = {**F[d], 'height_roof': str(round(h / 0.3048, 1)), 'guess': True}; first += 1
    if d in guessed and F[d]['bin'] not in HEIGHTS:
        h = on_map(shapely.make_valid(g)); mapped += h > 6
        if h > 6: F[d] = {**F[d], 'height_roof': str(round(h / 0.3048, 1))}
    x, y = g.centroid.x, g.centroid.y; k = (int(x // UNIT), int(y // UNIT))
    q = filed.get(F[d]['bin'])
    # (The site office of a tower that has its number, or its first corner: not the tower. That one gets its lot below, once somebody lives in it.)
    if q and q['floors'] >= 4 and q['area'] and num(F[d]['construction_year'] or 2020) >= 2014 and str(F[d]['bin']) not in drawn_by_hand and g.area * meters(k[1]) ** 2 < 0.2 * q['area'] / (q['floors'] + 1.5) and not as_high(g, k, q['h']): sheds.append(f"{q['name']} {q['h']:.0f} m"); F[d] = {**F[d], 'last_status_type': 'Demolition'}; continue
    n += 1
    if q and not F[d].get('tiers') and q['h'] > 40 and num(F[d]['construction_year']) >= 2014 and 0.75 < num(F[d]['height_roof']) * 0.3048 / q['h'] < 1.33:
        s = permits.bulk({**q, 'h': num(F[d]['height_roof']) * 0.3048}, g.area * meters(k[1]) ** 2)
        if s: F[d]['bulk'] = s
    if F[d].get('tiers'):
        s = F[d].pop('tiers'); o, m = np.array([k[0] * UNIT, k[1] * UNIT], float), meters(k[1]); a = max(getattr(g, 'geoms', [g]), key=lambda v: v.area); a = shapely.transform(a, lambda c: (c - o) * m)
        F[d]['steps'] = degrees(permits.steps({'tiers': [[t, v / s[0][1]] for t, v in s]}, a, a), o, m)
    T[k].append((d, F[d], g))
print('playing fields', len(played), *played, sep='; '); print('outlines of sheds and site offices', len(sheds), *sheds, sep='; ')
print('of these with a height in OpenStreetMap', mapped, 'on the list as their first floors', first)
# Finished, with a certificate to live or work in it, and not on the list of outlines yet: on their tax lots (permits.py).
C = sorted(permits.not_listed(J, F), key=lambda q: -q['h']); LOT = permits.lots([q['bbl'] for q in C]); blocks = defaultdict(list); added = defaultdict(int); big = []; cleared = set(); taken = set(); swaps = []
def units(g): return shapely.make_valid(shapely.transform(shapely.geometry.shape(g), lambda c: np.stack(lonlat_units(c[:, 0], c[:, 1]), 1)))
for b in LOT: blocks[b[:6]].append(b)
places = {}; where = defaultdict(list)
for i, q in enumerate(C):
    if q['bbl'] not in LOT and (b := permits.new_number(q, LOT, blocks[q['bbl'][:6]])): q['bbl'] = b
    if q['bbl'] not in LOT: added['no lot'] += 1; big += [f"{q['name']} {q['h']:.0f} m (no lot)"] * (q['h'] > 18); continue
    g = units(LOT[q['bbl']][0]) if LOT[q['bbl']][0] else shapely.Point(); g = max(getattr(g, 'geoms', [g]), key=lambda v: v.area, default=g)
    if g.is_empty: added['no lot'] += 1; continue
    places[i] = g; where[(int(g.centroid.x // UNIT), int(g.centroid.y // UNIT))].append(i)
for k, v in where.items():
    m = meters(k[1]); box = shapely.box(k[0] * UNIT, k[1] * UNIT, (k[0] + 1) * UNIT, (k[1] + 1) * UNIT); o = np.array([k[0] * UNIT, k[1] * UNIT], float); M = lambda g: shapely.transform(g, lambda c: (c - o) * m)
    S = [(b['doitt'], M(u), max(b['hs']) * STEP) for p in glob.glob(f'{OUT}/t/{k[0]}_{k[1]}.DA*') for b in pickle.load(open(p, 'rb')) if b['doitt'] not in gone and b['hs'] and (u := ground(b)) is not None]
    N = [M(shapely.make_valid(q[2])) for a in (-1, 0, 1) for b in (-1, 0, 1) for q in T.get((k[0] + a, k[1] + b), [])]; st, nt = shapely.STRtree([q[1] for q in S]), shapely.STRtree(N)
    for i in v:
        q, lot, l = C[i], M(places[i]), LOT[C[i]['bbl']][1]; tell = f"{q['name']} {q['h']:.0f} m"
        # (The highest of a lot. The garage behind it has a permit of its own, and nobody says where on the lot it stands.)
        if q['bbl'] in taken: added['a second one on the lot'] += 1; continue
        if any(shapely.area(shapely.intersection(N[j], lot)) > min(0.2 * lot.area, 0.6 * N[j].area) for j in nt.query(lot, predicate='intersects')): added['a new outline there'] += 1; big += [tell + ' (a new outline there)'] * (q['h'] > 18); continue
        there = [S[j] for j in st.query(lot, predicate='intersects') if shapely.area(shapely.intersection(S[j][1], lot)) > 0.6 * S[j][1].area and S[j][1].area > 20]
        others = [s for s in there if (F.get(s[0]) or {}).get('bin') != q['bin']]; covered = sum(s[1].area for s in others)
        if lot.area > 2500 and covered > 0.12 * lot.area and any(s[2] > 7 for s in others): added['one of several on a large lot'] += 1; big.append(tell + ' (one of several)'); continue
        about = [M(max(getattr(g, 'geoms', [g]), key=lambda v: v.area)) for b in blocks[q['bbl'][:6]] if b != q['bbl'] if LOT[b][0] for g in [units(LOT[b][0])] if not g.is_empty and shapely.distance(g, places[i]) * m < 40]
        g = permits.on_lot(q, lot, about, [S[j][1] for j in st.query(lot.buffer(26), predicate='intersects') if not any(S[j][0] == s[0] for s in there)], l)
        if g is None or g.area < 25: added['no room'] += 1; big.append(tell + ' (no room)'); continue
        # (Lived in before the scan of May 2021, and the scan has nothing of the kind there: then it is somewhere else.)
        if q['open'] < '2021-03' and eyes and q['h'] > 8:
            z = eyes.at(eyes.feet(shapely.get_coordinates(shapely.transform(shapely.MultiPoint([shapely.Point(p) for p in np.random.default_rng(1).uniform(g.bounds[:2], g.bounds[2:], (300, 2)) if shapely.contains_xy(g, *p)]), lambda c: c / m + o))), 'b')
            low = eyes.around(shapely.transform(g, lambda c: c / m + o), m)
            if z is not None and low is not None and np.isfinite(z).mean() > 0.4 and np.nanpercentile(z, 80) - low < 0.55 * q['h']: added['not in the scan'] += 1; big += [tell + ' (not in the scan)'] * (q['h'] > 18); continue
        # (What stands there is about the same: then it stays, with the shape that was surveyed.)
        if not q.get('tiers') and there and 0.6 < sum(s[1].area for s in there) / g.area < 1.6 and 0.75 < max(s[2] for s in there) / q['h'] < 1.33: added['like what is there'] += 1; big += [tell + ' (like what is there)'] * (q['h'] > 18); continue
        # (It only takes the place of something lower or smaller. Else it is a second building on the lot, like the little one behind Borough Hall in Brooklyn.)
        if there and sum(s[1].area * s[2] for s in there) > g.area * q['h'] and q['h'] < 1.2 * max(s[2] for s in there): added['smaller than what is there'] += 1; big += [tell + ' (smaller than what is there)'] * (q['h'] > 18); continue
        d = 900000000 + int(q['bin']) % 1000000 + int(q['bin'][0]) * 1000000 if q['bin'][1:] != '000000' else 910000000 + i
        while d in F: d += 20000000
        F[d] = {'bin': q['bin'], 'doitt_id': str(d), 'name': '', 'construction_year': q['open'][:4], 'height_roof': str(round(q['h'] / 0.3048, 1)), 'ground_elevation': '', 'feature_code': '2100', 'base_bbl': q['bbl'], 'mappluto_bbl': q['bbl'], 'last_status_type': 'Constructed', 'last_edited_date': q['day'], 'geom_source': 'Lot', 'floors': q['floors'], 'address': q['name']}
        if q.get('tiers'): F[d]['steps'] = degrees(permits.steps(q, lot, g), o, m)
        elif q['h'] > 40 and permits.bulk(q, g.area): F[d]['bulk'] = permits.bulk(q, g.area)
        if there: swaps.append((sum(s[1].area * s[2] for s in there), g.area * q['h'], q['name'], q['bin'], round(q['h'], 1), round(g.area), q['open'], [((F.get(s[0]) or {}).get('bin'), round(s[1].area), round(s[2], 1), (F.get(s[0]) or {}).get('construction_year')) for s in there]))
        cleared |= {s[0] for s in there}; g = shapely.transform(g, lambda c: c / m + o); T[(int(g.centroid.x // UNIT), int(g.centroid.y // UNIT))].append((d, F[d], g)); added['placed'] += 1; taken.add(q['bbl']); added['old ones taken out'] += len(there); n += 1
        if q['h'] > 40: big.append('placed: ' + tell)
# An outline that is much too small for the floors that were filed is the house before it, or the first corner: then it stands on its lot.
def small(k, d, rec, g):
    q = filed.get(rec['bin']); a = g.area * meters(k[1]) ** 2
    return q if q and q['floors'] >= 5 and q['area'] and (q['open'] or num(lot_of(rec).get('yearbuilt')) >= 2014) and num(rec['construction_year']) >= 2014 and rec.get('geom_source') != 'Lot' and not rec.get('steps') and str(rec['bin']) not in drawn_by_hand and a < min(700, 0.66 * q['area'] / (q['floors'] + 1.5)) and not as_high(g, k, q['h']) else None
few = [(k, i, q) for k in T for i, o in enumerate(T[k]) if (q := small(k, *o))]; on = defaultdict(set); wider = []
for v in T.values():
    for d, rec, g in v: on[rec['mappluto_bbl']].add(rec['bin'])
LOT = permits.lots([b for k, i, q in few for b in (q['bbl'], T[k][i][1]['mappluto_bbl'])]); blocks = defaultdict(list)
for b in LOT: blocks[b[:6]].append(b)
for k, i, q in few:
    d, rec, g = T[k][i]; b = rec['mappluto_bbl'] if rec['mappluto_bbl'] in LOT else q['bbl']; m = meters(k[1]); o = np.array([k[0] * UNIT, k[1] * UNIT], float); M = lambda g: shapely.transform(g, lambda c: (c - o) * m)
    if b not in LOT or not LOT[b][0] or len(on[rec['mappluto_bbl']]) > 1: continue
    one = lambda g: max(getattr(g, 'geoms', [g]), key=lambda v: v.area); lot = units(LOT[b][0]); about = [M(one(v)) for c in blocks[b[:6]] if c != b and LOT[c][0] for v in [units(LOT[c][0])] if not v.is_empty and shapely.distance(v, lot) * m < 40]
    p = permits.on_lot(q, M(one(lot)), about, [], LOT[b][1]); was = M(shapely.make_valid(g))
    if p is None or p.area < 1.25 * was.area or shapely.area(shapely.intersection(p, was)) < 0.5 * was.area: continue
    wider.append(f"{q['name']} {q['h']:.0f} m: {was.area:.0f} -> {p.area:.0f}"); T[k][i] = (d, rec, shapely.transform(p, lambda c: c / m + o)); rec.pop('bulk', 0)
print('outlines too small for their floors', len(few), 'on their lots', len(wider), *wider, sep='; ')
pickle.dump(swaps, open(f'{OUT}/swaps.pickle', 'wb')); gone |= cleared; print('finished and not on the list', len(C), dict(added)); print(*big, sep='; ')
# The list can have an old and a new outline of one building side by side. Where a surveyed building stays, a new outline over it is only what
# goes past it; unless the new one is of another height and from after the survey, then the old one is gone.
def clean(g, m):
    q = shapely.make_valid(g).buffer(-1.5 / m).buffer(1.5 / m); q = [v for v in getattr(q, 'geoms', [q]) if v.geom_type == 'Polygon' and v.area * m * m > 60]
    return None if not q else q[0] if len(q) == 1 else shapely.MultiPolygon(q)
stay = defaultdict(list); twice = cut = 0
for k in {(a + x, b + y) for x, y in T for a in (-1, 0, 1) for b in (-1, 0, 1)}:
    near = [q[2] for a in (-1, 0, 1) for b in (-1, 0, 1) for q in T.get((k[0] + a, k[1] + b), [])]
    if not near: continue
    tree = shapely.STRtree(near)
    for p in glob.glob(f'{OUT}/t/{k[0]}_{k[1]}.DA*'):
        for b in pickle.load(open(p, 'rb')):
            if b['doitt'] not in F or b['doitt'] in gone: continue
            c = np.array(b['cols'], float)
            if not len(tree.query(shapely.box(*c.min(0), *c.max(0)), predicate='intersects')): continue
            u = ground(b)
            if u is not None: stay[k].append((b['doitt'], u, max(b['hs']) * STEP))
for k in list(T):
    m = meters(k[1]); near = [o for a in (-1, 0, 1) for b in (-1, 0, 1) for o in stay.get((k[0] + a, k[1] + b), [])]; keep = []; tree = shapely.STRtree([o[1] for o in near]) if near else None
    for d, rec, g in T[k]:
        g = shapely.make_valid(g); now = num(rec['height_roof']) * 0.3048; off = []
        for j in tree.query(g, predicate='intersects') if tree else []:
            o, u, h = near[j]; both = shapely.area(shapely.intersection(u, g))
            if o in gone or both * m * m < 40 or both < 0.5 * min(u.area, g.area): continue
            # (A tower on what was a corner of a longer house, the rest of which still stands: it stands over that corner, a hand outside its walls.)
            if now > h + 8 and num(rec['construction_year']) >= 2020 and both > 0.85 * g.area and both < 0.5 * u.area: g = shapely.make_valid(g).buffer(0.12 / m, join_style='mitre'); continue
            if abs(h - now) > max(3, 0.2 * h) and num(rec['construction_year']) >= 2014 and both > 0.5 * u.area: gone.add(o); twice += 1
            else: off.append(u)
        if off:
            rest = clean(shapely.difference(g, shapely.union_all(off).buffer(0.8 / m)), m); cut += 1
            if rest is None or rest.area < 0.15 * g.area: continue
            g = rest
        keep.append((d, rec, g))
    T[k] = keep
print('old ones under a new one taken out', twice, 'new ones cut back or left out', cut)
# Surveyed buildings whose number the city has given up. Many still stand: renumbered, or merged with a neighbor into one outline. They keep
# their surveyed shape, under the number of today: (file, place in it) -> number.
same, lost = {}, []; inside = lambda u, g: shapely.area(shapely.intersection(u, g)) / max(u.area, 1e-9)
old = defaultdict(list)
for p in sorted(glob.glob(f'{OUT}/t/*_*.DA*')):
    k = tuple(map(int, os.path.basename(p).split('.')[0].split('_')))
    for i, b in enumerate(pickle.load(open(p, 'rb'))):
        if b['doitt'] in F or b['doitt'] in cleared: continue
        u = ground(b)
        if u is not None: old[k].append(((os.path.basename(p), i), u, max(b['hs']) * STEP, (os.path.basename(p), i) in since))
def about(k): return [(a + k[0], b + k[1]) for a in (-1, 0, 1) for b in (-1, 0, 1)]
# 1. New outlines that are old buildings: one or several fill it and are as high. What only partly fills it stays too, and the new part is the rest.
for k in T:
    near = [o for q in about(k) for o in old.get(q, []) if o[0] not in same and not o[3]]
    if not near: continue
    tree = shapely.STRtree([o[1] for o in near]); keep = []
    for d, rec, g in T[k]:
        if rec.get('geom_source') == 'Lot': keep.append((d, rec, g)); continue
        g = shapely.make_valid(g); now = num(rec['height_roof']) * 0.3048
        mine = [near[j] for j in tree.query(g, predicate='intersects') if near[j][0] not in same and inside(near[j][1], g) > 0.7]
        full = inside(g, shapely.union_all([o[1] for o in mine])) if mine else 0; high = max((o[2] for o in mine), default=0)
        fits = abs(high - now) <= max(2.5, (0.15 if full > 0.7 else 0.2) * high)
        if fits and full > 0.45:
            for o in mine: same[o[0]] = d
            if full > 0.7: continue
            m = meters(k[1]); rest = shapely.difference(g, shapely.union_all([o[1] for o in mine]).buffer(0.8 / m)).buffer(-1.5 / m).buffer(1.5 / m)
            rest = [q for q in getattr(rest, 'geoms', [rest]) if q.geom_type == 'Polygon' and q.area * m * m > 60]
            if not rest: continue
            g = shapely.MultiPolygon(rest) if len(rest) > 1 else rest[0]
        keep.append((d, rec, g))
    T[k] = keep
print('old buildings under a new number', len(same))
# 2. Those that no new outline covers: does an outline of today cover them? (The city's list is asked by points, a hundred at a time.)
for k in old:
    near = [shapely.make_valid(q[2]) for v in about(k) for q in T.get(v, [])]; tree = shapely.STRtree(near) if near else None
    for key, u, h, _ in old[k]:
        if key in same: continue
        j = tree.query(u, predicate='intersects') if tree else []
        if len(j) and inside(u, shapely.union_all([near[q] for q in j])) > 0.35: continue
        lost.append((key, u, h, k))
cache = f'{DATA}/soc/merged.json'; C = json.load(open(cache)) if os.path.exists(cache) else {'asked': [], 'found': {}}; asked = set(C['asked'])
def lonlat(q): n = 2 ** Z * UNIT; return f'{q[0] / n * 360 - 180:.6f} {float(np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * q[1] / n))))):.6f}'
spots = [(key, lonlat(shapely.get_coordinates(u.representative_point())[0])) for key, u, h, k in lost]; ask = [s for s in spots if s[1] not in asked]; print('without an outline', len(lost), 'to ask', len(ask))
def query(part):
    u = 'https://data.cityofnewyork.us/resource/5zhs-2jue.geojson'
    body = urllib.parse.urlencode({'$select': 'doitt_id,the_geom', '$limit': 5000, '$where': "intersects(the_geom,'MULTIPOINT(" + ','.join(f'({s[1]})' for s in part) + ")')"})
    for attempt in range(5):
        try: return part, json.load(urllib.request.urlopen(u + '?' + body, timeout=90))['features']
        except OSError as e: print(e, flush=True); time.sleep(5 * (attempt + 1))
    return part, None
from concurrent.futures import ThreadPoolExecutor
with ThreadPoolExecutor(3) as ex:
    for part, got in ex.map(query, [ask[i:i + 100] for i in range(0, len(ask), 100)]):
        if got is None: continue
        for q in got: C['found'][q['properties']['doitt_id']] = q['geometry']
        C['asked'] += [s[1] for s in part]
json.dump(C, open(cache, 'w'))
now = [(int(d), shapely.make_valid(shapely.transform(shapely.geometry.shape(g), lambda c: np.stack(lonlat_units(c[:, 0], c[:, 1]), 1)))) for d, g in C['found'].items()]
tree = shapely.STRtree([g for _, g in now]); back = 0
for key, u, h, k in lost:
    best = max(((inside(u, now[j][1]), now[j][0]) for j in tree.query(u, predicate='intersects')), default=(0, None))
    if best[0] > 0.5 and best[1] in F and F[best[1]]['last_status_type'] != 'Demolition': same[key] = best[1]; back += 1
print('merged into an outline that was there before', back, 'torn down', len(lost) - back)
# The floors on top of old houses, and the upper floors of rebuilt ones where they are smaller than the lowest.
LOT = permits.lots([q['bbl'] for *_, share, q in on_top if share < 1] + [r['mappluto_bbl'] or r['base_bbl'] for v in T.values() for _, r, _ in v if r.get('upper')]); blocks = defaultdict(list)
for b in LOT: blocks[b[:6]].append(b)
def smaller(u, share, bbl, k, m):
    """The part of an outline (in meters from the corner of the tile) that the upper floors take."""
    o = np.array([k[0] * UNIT, k[1] * UNIT], float); M = lambda g: shapely.transform(g, lambda c: (c - o) * m); g = max(getattr(u, 'geoms', [u]), key=lambda v: v.area); lot = None; about = []
    if bbl in LOT and LOT[bbl][0]:
        q = units(LOT[bbl][0]); lot = M(max(getattr(q, 'geoms', [q]), key=lambda v: v.area)); about = [M(max(getattr(v, 'geoms', [v]), key=lambda w: w.area)) for b in blocks[bbl[:6]] if b != bbl and LOT[b][0] for v in [units(LOT[b][0])] if not v.is_empty and shapely.distance(v, q) * m < 40]
    return M(g), (permits.upper(M(g), lot, about, share) if share < 1 else M(g)), o
tops = 0
for d, u, now, h, base, k, m, share, q in on_top:
    if d in gone: continue
    g, part, o = smaller(u, share, q['bbl'], k, m); up = [(part.buffer(-0.05, join_style='mitre'), max(now - 0.3, 0), h)]
    if part.geom_type != 'Polygon' or part.area < 12: continue
    # (Seen by the laser: with the outline that it saw.)
    if 'seen' in q:
        seen = [(shapely.Polygon((c - o) * m), max(lo, now - 0.3), hi) for c, lo, hi, *_ in eyes.shape(u, base, m, 0, {}) or [] if hi > now + 1.5]; seen = [v for v in seen if v[0].area > 12 and v[0].is_valid and v[2] < 1.5 * h + 5]
        if not seen: continue
        up = seen; h = max(v[2] for v in up); part = max((v[0] for v in up), key=lambda v: v.area)
    rec = {**F[d], 'height_roof': str(round(h / 0.3048, 1)), 'ground_elevation': str(round(base / 0.3048, 2)), 'construction_year': q['open'][:4], 'floors': q['floors'], 'address': q['name'], 'steps': degrees(up, o, m)}
    T[k].append((d, rec, shapely.transform(part, lambda c: c / m + o))); tops += 1
for k in T:
    for i, (d, rec, g) in enumerate(T[k]):
        if not rec.get('upper') or rec.get('steps') or on_map(shapely.make_valid(g)) > 0.8 * rec['upper'][1]: continue
        a, h, share = rec['upper']; whole, part, o = smaller(g, share, rec['mappluto_bbl'] or rec['base_bbl'], k, meters(k[1]))
        if part.geom_type == 'Polygon' and part.area > 12: rec['steps'] = degrees([(whole, 0.0, a), (part, a, h)], o, meters(k[1]))
print('floors put on top of old houses', tops)
# (An old house whose whole outline lies in that of a new tower.) And: which are new altogether, not old ones with a new year (then the
# Landmarks Commission still has the house before them), and how high they were filed.
swallowed = 0
for k in T:
    G = [shapely.make_valid(g) for _, _, g in T[k]]; tree = shapely.STRtree(G); keep = []; year = [num(r['construction_year']) for _, r, _ in T[k]]
    for i, (d, rec, g) in enumerate(T[k]):
        if year[i] < 2014 and any(j != i and year[j] >= 2015 and num(T[k][j][1]['height_roof']) > num(rec['height_roof']) and inside(G[i], G[j]) > 0.9 for j in tree.query(G[i], predicate='intersects')): swallowed += 1; continue
        q = filed.get(rec['bin']); anew = rec.get('geom_source') == 'Lot' or year[i] >= 2012 and (bool(q) and q['asked'] >= '2005' or num(lot_of(rec).get('yearbuilt')) >= 2012)
        if anew: rec['anew'] = True
        if permit(rec): rec['filed'] = permit(rec)
        keep.append((d, rec, g))
    T[k] = keep
print('old outlines inside a new one', swallowed)
pickle.dump(same, open(f'{OUT}/same.pickle', 'wb'), protocol=5)
pickle.dump(dict(T), open(f'{OUT}/new.pickle', 'wb'), protocol=5); pickle.dump(gone, open(f'{OUT}/gone.pickle', 'wb'), protocol=5)
print('new buildings', n, 'in', len(T), 'tiles')
