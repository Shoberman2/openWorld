"""Step 1: the city's 3-D Building Model (aerial survey, NYC OTI) into buildings made of columns, heights, walls and roofs.

  python shape.py <area.gdb> <out.pickle>

A building keeps every wall and roof of the survey. Points become columns (a place on the map, 5.7 cm steps) and heights (5 cm steps),
so that a wall is four small numbers. The survey is in NAD83 state plane feet; the city's own published outlines, the street map and
the aerial photos are in WGS84: a constant step of 0.92 m north and 0.12 m west (measured on 312 buildings in three places).
"""
import pickle, sys
from collections import defaultdict
import numpy as np, pyogrio, shapely
from pyproj import Transformer

Z, UNIT = 14, 32768            # tiles of zoom 14, 32768 steps each
FT = 0.3048006096
STEP = 0.05                    # a step of height, meters
NORTH, EAST = 0.92 / 111132.0, -0.122 / 84400.0   # degrees
_tr = Transformer.from_crs(2263, 4326, always_xy=True)

def tile_units(x, y):
    """State plane feet to steps of the zoom-14 tile grid (x east, y south)."""
    lon, lat = _tr.transform(x, y)
    return lonlat_units(np.asarray(lon) + EAST, np.asarray(lat) + NORTH)

def lonlat_units(lon, lat):
    n = 2 ** Z * UNIT
    s = np.sin(np.radians(lat))
    return (np.asarray(lon) + 180) / 360 * n, (0.5 - np.log((1 + s) / (1 - s)) / (4 * np.pi)) * n

def normal(c):
    a = c - c[0]
    n = np.cross(a[1:-1], a[2:]).sum(0)
    return n, np.linalg.norm(n) / 2

def building(polys, X, Y):
    """polys: list of (k, 3) arrays in feet, X/Y: the same corners in tile steps."""
    col, hgt = {}, {}
    def C(p, x, y):
        k = (p[0], p[1])
        if k not in col: col[k] = (len(col), int(round(x)), int(round(y)))
        return col[k][0]
    base = min(c[:, 2].min() for c in polys)
    def H(z):
        k = int(round((z - base) * FT / STEP))
        return hgt.setdefault(k, len(hgt))
    H(base)
    walls, flats, tilted = [], [], []
    for c, x, y in zip(polys, X, Y):
        n, A = normal(c)
        if A < 0.05: continue
        n = n / (2 * A)
        if abs(n[2]) > 0.9995:
            flats.append((H(c[:, 2].mean()), [C(p, a, b) for p, a, b in zip(c, x, y)], A * FT * FT, float(c[:, 2].mean())))
            continue
        # The survey's faces look inward.
        out = -n
        if abs(n[2]) < 0.02 and len(c) == 4:
            k = {}
            for p, a, b in zip(c, x, y): k.setdefault((p[0], p[1]), []).append((p[2], a, b))
            if len(k) == 2:
                (ka, va), (kb, vb) = k.items()
                za, zb = sorted(v[0] for v in va), sorted(v[0] for v in vb)
                if len(za) == 2 and len(zb) == 2 and abs(za[0] - zb[0]) < 0.08 and abs(za[1] - zb[1]) < 0.08:
                    if za[1] - za[0] < 0.1: continue
                    d = (kb[0] - ka[0], kb[1] - ka[1])
                    # From a to b the outside is on the right in (east, north): the way round the app's own walls run.
                    if -d[1] * out[0] + d[0] * out[1] > 0: ka, kb, va, vb = kb, ka, vb, va
                    walls.append((C(ka, va[0][1], va[0][2]), C(kb, vb[0][1], vb[0][2]), H(za[0]), H(za[1])))
                    continue
        pts = [(C(p, a, b), H(p[2])) for p, a, b in zip(c, x, y)]
        tilted.append((pts, tuple(round(float(v), 3) for v in out)))
    hs = [k for k, _ in sorted(hgt.items(), key=lambda t: t[1])]
    cs = [(x, y) for _, x, y in sorted(col.values())]
    # Which horizontal faces are roofs. (The survey draws them all alike.) Where walls end at an edge from below it is one. Where walls only begin
    # there it is an underside if something lies over it, and otherwise a roof behind its parapet. Undersides near the ground are not kept.
    top, bottom = set(), set()
    for a, b, lo, hi in walls: top.add((min(a, b), max(a, b), hi)); bottom.add((min(a, b), max(a, b), lo))
    for pts, _ in tilted:
        for (a, ha), (b, hb) in zip(pts, pts[1:] + pts[:1]):
            if ha == hb: top.add((min(a, b), max(a, b), ha))
    roofs, under, floor = [], [], []; plan = None
    for h, ring, A, z in flats:
        e = [(min(a, b), max(a, b), h) for a, b in zip(ring, ring[1:] + ring[:1])]
        t = sum(k in top for k in e); u = sum(k in bottom for k in e)
        up = hs[h] * STEP
        if up < 0.6: floor.append(ring); continue
        if t == 0 and u > 0:
            if plan is None:
                plan = [(hs[f], shapely.make_valid(shapely.Polygon([cs[i] for i in r]))) for f, r, _, _ in flats if len(set(r)) > 2]
                plan += [(max(hs[f] for _, f in pts), shapely.make_valid(shapely.Polygon([cs[i] for i, _ in pts]))) for pts, _ in tilted if len({i for i, _ in pts}) > 2]
            me = shapely.make_valid(shapely.Polygon([cs[i] for i in ring])) if len(set(ring)) > 2 else None
            over = [g for f, g in plan if f > hs[h] + 6 and g.intersects(me)] if me is not None and me.area > 0 else []
            if over and shapely.area(shapely.intersection(me, shapely.union_all(over))) > 0.5 * me.area:
                (floor.append(ring) if up < 4.5 else under.append((h, ring))); continue
        roofs.append((h, ring))
    return dict(base=base * FT, cols=cs, hs=hs, walls=walls, roofs=roofs, under=under, tilted=tilted, floor=floor)

def area(path):
    layer = pyogrio.list_layers(path)[0][0]
    _, _, geo, attr = pyogrio.raw.read(path, layer=layer)
    g = shapely.from_wkb(geo); bins, doitt = attr[0], attr[1]
    parts, owner = shapely.get_parts(g, return_index=True)
    xyz, of = shapely.get_coordinates(parts, include_z=True, return_index=True)
    X, Y = tile_units(xyz[:, 0], xyz[:, 1])
    first = np.searchsorted(of, np.arange(len(parts) + 1))
    start = np.searchsorted(owner, np.arange(len(g) + 1))
    tiles = defaultdict(list)
    for i in range(len(g)):
        polys, xs, ys = [], [], []
        for p in range(start[i], start[i + 1]):
            a, b = first[p], first[p + 1] - 1      # without the closing point
            if b - a < 3: continue
            polys.append(xyz[a:b]); xs.append(X[a:b]); ys.append(Y[a:b])
        if not polys: continue
        b = building(polys, xs, ys)
        if not b['cols']: continue
        c = np.array(b['cols']); mx, my = (c.min(0) + c.max(0)) / 2
        b['bin'], b['doitt'] = (int(v) if v == v and v is not None else 0 for v in (bins[i], doitt[i]))
        tiles[(int(mx // UNIT), int(my // UNIT))].append(b)
    return dict(tiles)

if __name__ == '__main__':
    import time
    t = time.time(); T = area(sys.argv[1])
    with open(sys.argv[2], 'wb') as f: pickle.dump(T, f, protocol=5)
    n = sum(len(v) for v in T.values()); w = sum(len(b['walls']) for v in T.values() for b in v)
    print(sys.argv[1].split('/')[-1][:5], 'buildings', n, 'tiles', len(T), 'walls', w, 'roofs', sum(len(b['roofs']) for v in T.values() for b in v),
          'undersides', sum(len(b['under']) for v in T.values() for b in v), 'tilted', sum(len(b['tilted']) for v in T.values() for b in v), round(time.time() - t), 's')

def own_lot(P, f):
    """The tax lot that a building of the city's list stands on. (A condominium's lot can hold the house next door as well, with a lot of its
    own: the Art Students League is not as high as Central Park Tower, which hangs over it.)"""
    a, b = P.get(f['mappluto_bbl']), P.get(f['base_bbl']); n = lambda k: float((b or {}).get(k) or 0)
    return b if b and (not a or n('numfloors') >= 1 and n('yearbuilt') > 0) else a

def reach(h, floors, permit=0):
    """How high the laser may have seen a building of this height on record: a low house with a few floors is not the bridge or the tower over
    it. (Where there are more floors, the list can be wrong and the laser is right: 425 Park Avenue has its old height.)"""
    p = 1.1 * permit + 2
    return max(3 * h + 30, floors * 5) if floors > 6 else max(1.5 * h + 10, floors * 6, p) if floors >= 3 else max(1.35 * h + 8, floors * 5, p) if floors >= 1 else max(2 * h + 10, p)
