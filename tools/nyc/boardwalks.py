"""The boardwalks along the ocean: Coney Island and Brighton Beach (Riegelmann), South Beach (Franklin D. Roosevelt), the Rockaways.

  python boardwalks.py        writes client/src/earth/build/nyc-boardwalks.json

The outlines: NYC Planimetric Database, Boardwalk (p9cw-7gsv), 2022. How high the deck lies: the laser survey of 2014 (see rails.py), its middle
height every 60 m; in the Rockaways, rebuilt higher from 2014 to 2017, the city's own elevation points on it (9uxf-ng6q, one every 200 ft).
Meters over the sea (NAVD 88). Each deck is level across, so one row of heights from west to east is enough;
its ramps down to the streets are left out. Needs numpy, shapely, laspy, lazrs.
"""
import concurrent.futures as cf, csv, io, json, math, os, urllib.parse, urllib.request
import numpy as np, shapely
from rails import CLIENT, E, UNIT, WORLD, Ground, get
csv.field_size_limit(10 ** 9); CITY = 'https://data.cityofnewyork.us/resource/'
#        a point on it, wood or (since the storm of 2012) concrete, measured by
WALKS = {'Riegelmann': (40.5733, -73.9796, True, 'laser'), 'South Beach': (40.58, -74.0765, True, 'laser'), 'Rockaway': (40.5856, -73.8015, False, 'city')}
def city(q): return urllib.request.urlopen(urllib.request.Request(CITY + q, headers={'User-Agent': 'city-model-build/1.0'}), timeout=60).read().decode()
def units(c): s = np.sin(np.radians(c[:, 1])); return np.c_[(c[:, 0] + 180) / 360, 0.5 - np.log((1 + s) / (1 - s)) / (4 * math.pi)] * E * 2 ** 14
def laser(area, level=8):
    """The survey's points on an area (units of the map): x, height, y."""
    import laspy
    x0, y0, _, x1, _, _ = json.loads(get('ept.json'))['bounds']; W = x1 - x0; m = shapely.transform(area, lambda c: np.c_[c[:, 0] * UNIT - WORLD / 2, WORLD / 2 - c[:, 1] * UNIT]); shapely.prepare(m); pages, nodes = ['0-0-0-0'], []
    with cf.ThreadPoolExecutor(8) as ex:
        while pages:
            more = []
            for h in ex.map(lambda p: json.loads(get(f'ept-hierarchy/{p}.json')), pages):
                for q, c in h.items():
                    D, a, b, _ = map(int, q.split('-')); s = W / 2 ** D
                    if D <= level and m.intersects(shapely.box(x0 + a * s, y0 + b * s, x0 + (a + 1) * s, y0 + (b + 1) * s)): (more if c == -1 else nodes).append(q)
            pages = more
        def read(q):
            l = laspy.read(io.BytesIO(get(f'ept-data/{q}.laz'))); x, y = np.asarray(l.x), np.asarray(l.y); on = shapely.contains_xy(m, x, y); return np.c_[(x[on] + WORLD / 2) / UNIT, np.asarray(l.z)[on], (WORLD / 2 - y[on]) / UNIT]
        return np.concatenate(list(ex.map(read, nodes)))
if __name__ == '__main__':
    A = [shapely.transform(shapely.from_wkt(r['the_geom']), units) for r in csv.DictReader(io.StringIO(city('p9cw-7gsv.csv?$limit=5000')))]; out = []; k = 1 / math.cos(math.radians(40.58))
    for name, (lat, lon, wood, by) in WALKS.items():
        at = shapely.Point(units(np.array([[lon, lat]]))[0]); g = min(A, key=lambda a: a.centroid.distance(at)); m = UNIT / k; g = max(g.geoms, key=lambda q: q.area)
        if by == 'laser': P = laser(g.buffer(-1.5 / m))
        else:
            b = shapely.transform(g, lambda c: np.c_[c[:, 0] / E / 2 ** 14 * 360 - 180, np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * c[:, 1] / E / 2 ** 14))))]).bounds
            R = json.loads(city('9uxf-ng6q.json?' + urllib.parse.urlencode({'$where': f'within_box(the_geom,{b[3]},{b[0]},{b[1]},{b[2]})', '$limit': 50000}))); Q = units(np.array([r['the_geom']['coordinates'][:2] for r in R])); on = shapely.contains_xy(g, Q[:, 0], Q[:, 1]); P = np.c_[Q[on, 0], np.array([float(r['elevation']) * 0.3048 for r in R])[on]]
        x0, _, x1, _ = g.bounds; n = round((x1 - x0) * m / 60); mid = np.linspace(x0, x1, n + 1); half = (60 if by == 'laser' else 130) / 2 / m; up = [np.median(P[near, 1]) if (near := abs(P[:, 0] - x) < half).sum() > (20 if by == 'laser' else 0) else np.nan for x in mid]
        up = np.interp(mid, mid[np.isfinite(up)], np.array(up)[np.isfinite(up)]); keep = [i for i in range(len(mid)) if i in (0, len(mid) - 1) or abs(up[i] - (up[i - 1] + up[i + 1]) / 2) > 0.02 or abs(up[i + 1] - up[i - 1]) > 0.05]
        if by == 'laser':
            # A ramp down to a street is no part of the level deck (spots of 4 m that lie over 0.5 m lower): the map's own path comes down there.
            q = 4 / m; cell = np.floor(P[:, [0, 2]] / q).astype(int); o = np.lexsort(cell.T); low = []
            for r in np.split(o, np.flatnonzero(np.any(np.diff(cell[o], axis=0) != 0, axis=1)) + 1):
                if len(r) > 5 and np.percentile(P[r, 1], 40) < np.interp(P[r, 0].mean(), mid, up) - 0.5: low.append(shapely.box(*cell[r[0]] * q, *(cell[r[0]] + 1) * q))
            ramps = shapely.union_all(low).buffer(1 / m).buffer(-2.5 / m).buffer(2.5 / m); left = g.difference(ramps).buffer(-1.5 / m).buffer(1.5 / m, join_style='mitre'); was = g.area; g = shapely.MultiPolygon([q for q in getattr(left, 'geoms', [left]) if q.area * m * m > 2000]); print(name, 'ramps', len(getattr(ramps, 'geoms', [ramps])), 'taken out', round((was - g.area) * m * m), 'm2')
        else:
            # Nobody measured the ramps down to the sand since the rebuilding: short parts under 9 m wide with a loose end are left to the map's paths too.
            loose = lambda q: (shapely.area(shapely.get_parts(g.difference(q.buffer(0.3 / m)))) * m * m > 300).sum() < 2
            thin = g.difference(g.buffer(-4.5 / m).buffer(4.6 / m, join_style='mitre')); ramps = shapely.union_all([q for q in getattr(thin, 'geoms', [thin]) if q.area * m * m < 1000 and loose(q)]).buffer(0.3 / m); left = g.difference(ramps).buffer(-1 / m).buffer(1 / m, join_style='mitre'); was = g.area; g = shapely.MultiPolygon([q for q in getattr(left, 'geoms', [left]) if q.area * m * m > 2000]); print(name, 'ramps taken out', round((was - g.area) * m * m), 'm2')
        shapes = [[np.array(r.coords)[:-1].round().astype(int) for r in [s.exterior, *[h for h in s.interiors if shapely.Polygon(h).area * m * m > 4]]] for s in (shapely.simplify(q, 0.4 / m) for q in getattr(g, 'geoms', [g]))]
        # The way it runs, for its planks: that of its longest side.
        box = np.array(shapely.minimum_rotated_rectangle(g).exterior.coords); d = np.diff(box, axis=0); d = d[np.hypot(*d.T).argmax()]; turn = math.atan2(d[1], d[0])
        c = shapely.points(np.random.default_rng(1).uniform(g.bounds[:2], g.bounds[2:], (40000, 2))); c = shapely.get_coordinates(c[shapely.contains(g, c)]); over = np.interp(c[:, 0], mid, up) - Ground().at(c)
        print(name, round(g.area * m * m), 'm2,', sum(len(r) for q in shapes for r in q), 'corners in', len(shapes), 'pieces, deck %.1f to %.1f m over the sea, over the ground of the app: %s' % (up.min(), up.max(), np.percentile(over, [2, 25, 50, 75, 98]).round(1)))
        for rings in shapes: out.append(dict(name=name, wood=wood, turn=round(turn, 3), up=[[int(round(mid[i])), round(float(up[i]), 2)] for i in keep], rings=[[*r[0].tolist(), *np.diff(r, axis=0).ravel().tolist()] for r in rings]))
    f = f'{CLIENT}/src/earth/build/nyc-boardwalks.json'; open(f, 'w').write('[\n' + ',\n'.join(json.dumps(o, separators=(',', ':')) for o in out) + '\n]\n'); print(os.path.getsize(f) // 1024, 'KB')
