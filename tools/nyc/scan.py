"""The roofs of buildings newer than the 3-D survey, out of the city's laser scan of May 2021 (points labeled building, leaf or ground).

    fetch   python scan.py names 200        which parts of the scan are needed: the 200 with the most new buildings, and Manhattan up to 110th Street
                                            (all 1,740 are 700 GB, these 105)
            python scan.py fetch 0/2        every second part, straight from New York State's server into small height pictures (scan.c)
    use     Scan().steps(outline, ground)   the building as a stack of flat steps: [(ring in tile steps, from, to: meters above its ground)]
            Scan().crowns(places, M)        how tall each tree is and how wide its crown (meters; 0 = not seen)
"""
import os, subprocess, sys, time
import numpy as np, shapely
from shapely import affinity
from scipy import ndimage
from shape import UNIT, Z
OUT = os.environ.get('NYC_OUT', 'out'); DATA = os.environ.get('NYC_DATA', 'data')
AT = 'ftp://ftp.gis.ny.gov/elevation/LIDAR/NYC_2021/'
N, SIDE = 1600, 2500.0                  # cells and US feet along the side of one part
FT = 1200 / 3937
CELL = 0.5                              # meters, of the grid a building is looked at in

def index():
    """The parts of the scan: name -> its south-west corner (feet)."""
    import pyogrio
    m, _, g, a = pyogrio.raw.read(f'{DATA}/scan/NYC2021_LAS_Index.shp')
    c = shapely.centroid(shapely.from_wkb(g)); k = list(m['fields']).index('FILENAME')
    return m['crs'], {f[:-4]: (np.floor(p.x / SIDE) * SIDE, np.floor(p.y / SIDE) * SIDE) for p, f in zip(c, a[k])}

def names(most):
    import json, pickle, pyogrio
    from pyproj import Transformer
    m, _, g, a = pyogrio.raw.read(f'{DATA}/scan/NYC2021_LAS_Index.shp'); g = shapely.from_wkb(g); nm = [f[:-4] for f in a[list(m['fields']).index('FILENAME')]]
    T = Transformer.from_crs('EPSG:4326', m['crs'], always_xy=True); feet = lambda c: np.stack(T.transform(c[:, 0], c[:, 1]), 1); S = Scan(); at, weight = [], []
    for L in pickle.load(open(f'{OUT}/new.pickle', 'rb')).values():
        for _, rec, poly in L:
            if float(rec['construction_year'] or 0) <= 2021: at.append((poly.centroid.x, poly.centroid.y)); weight.append((float(rec['height_roof'] or 0) * 0.3048) ** 2.2)
    i, j = shapely.STRtree(g).query(shapely.points(S.feet(np.array(at))), predicate='intersects'); w = np.zeros(len(g)); np.add.at(w, j, np.array(weight)[i])
    man = shapely.union_all([shapely.geometry.shape(q['geometry']) for q in json.load(open(f'{DATA}/soc/boro-water.geojson'))['features'] if q['properties']['boroname'] == 'Manhattan'])
    man = shapely.transform(shapely.intersection(man, shapely.box(-74.03, 40.69, -73.90, 40.802)), feet); order = np.argsort(-w)
    pick = [nm[k] for n, k in enumerate(order) if n < most or shapely.area(shapely.intersection(g[k], man)) > 0.12 * g[k].area]
    open(f'{OUT}/scan-names.txt', 'w').write('\n'.join(pick)); print(len(pick), 'parts of the scan')

def fetch(part):
    i, n = map(int, part.split('/')); _, at = index(); here = os.path.dirname(os.path.abspath(__file__)); exe = f'{OUT}/scan-one'
    if not os.path.exists(exe): subprocess.run(['cc', '-O2', '-o', exe, f'{here}/scan.c'], check=True)
    os.makedirs(f'{OUT}/scan', exist_ok=True)
    for f in open(f'{OUT}/scan-names.txt').read().split()[i::n]:
        to = f'{OUT}/scan/{f}.npz'
        if os.path.exists(to): continue
        for _ in range(3):
            c = subprocess.Popen(['curl', '-s', '-m', '600', f'{AT}{f}.las'], stdout=subprocess.PIPE)
            r = subprocess.run([exe, *map(str, at[f])], stdin=c.stdout, capture_output=True); c.stdout.close(); c.wait()
            if r.returncode == 0: break
            time.sleep(5)
        else: print(f, 'could not be fetched', flush=True); continue
        R = np.frombuffer(r.stdout[:N * N * 8], np.int16).reshape(4, N, N); n_ = np.frombuffer(r.stdout[N * N * 8:], np.uint8).reshape(N, N)
        np.savez_compressed(to + '.tmp.npz', b=R[0], v=R[1], g=R[2], u=R[3], n=n_, x0=at[f][0], y0=at[f][1]); os.rename(to + '.tmp.npz', to)

class Scan:
    def __init__(self):
        from pyproj import Transformer
        crs, at = index(); self.name = {(int(x // SIDE), int(y // SIDE)): f for f, (x, y) in at.items()}
        self.T = Transformer.from_crs('EPSG:4326', crs, always_xy=True); self.kept = {}; self.leaf = {}
    def feet(self, c):
        n = 2 ** Z * UNIT; x, y = self.T.transform(c[:, 0] / n * 360 - 180, np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * c[:, 1] / n))))); return np.stack([x, y], 1)
    def part(self, k):
        if k not in self.kept:
            f = f'{OUT}/scan/{self.name.get(k)}.npz'
            if len(self.kept) > 20: self.kept.pop(next(iter(self.kept)))
            self.kept[k] = {q: v for q, v in np.load(f).items() if q in 'bvgu'} if os.path.exists(f) else None
        return self.kept[k]
    def at(self, P, layer='b'):
        """The scan at points (feet): meters above the sea, nan where it has nothing; None if that part of the scan is not here."""
        q = np.floor(P / SIDE).astype(int); r = np.full(len(P), np.nan)
        for k in {tuple(v) for v in q.tolist()}:
            R = self.part(k)
            if R is None: return None
            m = (q[:, 0] == k[0]) & (q[:, 1] == k[1]); e = ((P[m] - np.array(k) * SIDE) * N / SIDE).astype(int).clip(0, N - 1)
            z = R[layer][e[:, 1], e[:, 0]].astype(float); z[z < -30000] = np.nan; r[m] = z * 0.1 * FT
        return r

    def leaves(self, k):
        """Height of the leaves over the ground in one part (fifths of a meter, 0 where there are none), and the highest within two meters."""
        if k not in self.leaf:
            R = self.part(k)
            if len(self.leaf) > 60: self.leaf.pop(next(iter(self.leaf)))
            if R is None: self.leaf[k] = None; return None
            g = R['g'].astype(np.float32); no = g < -30000
            if no.any(): g = g[tuple(ndimage.distance_transform_edt(no, return_distances=False, return_indices=True))] if not no.all() else np.zeros_like(g)
            g = ndimage.uniform_filter(g, 9); v = np.where(R['v'] < -30000, 0, (R['v'] - g) * 0.1 * FT * 5).clip(0, 225).astype(np.uint8)
            v[(R['b'] > -30000) & (R['b'] > g + 98) & (R['b'] > R['v'] - 30.0)] = 0       # a roof under a branch is a roof
            v = ndimage.median_filter(v, 3); self.leaf[k] = {'leaf': v, 'tall': ndimage.maximum_filter(v, 9)}
        return self.leaf[k]
    def of(self, P, layer):
        q = np.floor(P / SIDE).astype(int); r = np.zeros(len(P), np.float32); key = q[:, 0] * 100000 + q[:, 1]
        for u in np.unique(key):
            m = key == u; k = (int(u // 100000), int(u % 100000)); R = self.leaves(k)
            if R is None: continue
            e = ((P[m] - np.array(k) * SIDE) * N / SIDE).astype(int).clip(0, N - 1); r[m] = R[layer][e[:, 1], e[:, 0]] * 0.2
        return r
    def crowns(self, places):
        from scipy.spatial import cKDTree
        P = self.feet(np.asarray(places, float)); tall = self.of(P, 'tall'); wide = np.zeros(len(P)); on = np.flatnonzero(tall > 2.5)
        if not len(on): return np.zeros(len(P)), wide
        # Outward in eight directions, as far as the leaves are at least a third of its height and no other tree is nearer.
        T = cKDTree(P); reach = np.zeros((len(on), 8)); live = np.ones((len(on), 8), bool)
        for m in np.arange(0.75, 13, 0.5):
            for d in range(8):
                a = np.flatnonzero(live[:, d])
                if not len(a): continue
                p = P[on[a]] + np.array([np.cos(d * np.pi / 4), np.sin(d * np.pi / 4)]) * m / FT
                ok = (self.of(p, 'leaf') > tall[on[a]] * 0.34) & (T.query(p)[1] == on[a]); live[a[~ok], d] = False; reach[a[ok], d] = m
        wide[on] = 2 * np.sort(reach, 1)[:, 2:7].mean(1); bad = wide < 1.2; wide[bad] = 0
        return np.where(bad, 0, tall), wide

    def look(self, poly, M):
        """The building's own grid: heights (nan = unknown) with its walls along the rows and columns, and the way back from it to tile steps."""
        ring = np.array(poly.exterior.coords); e = np.diff(ring, axis=0); L = np.hypot(*e.T); a = np.degrees(np.arctan2(e[:, 1], e[:, 0])) % 90
        off = lambda c: np.abs((a - c + 45) % 90 - 45)
        best = max(np.arange(0, 90, 0.5), key=lambda c: L[off(c) < 2].sum()); near = off(best) < 3
        turn = best + (((a[near] - best + 45) % 90 - 45) * L[near]).sum() / max(L[near].sum(), 1e-9)
        o = ring[0]; flat = affinity.scale(affinity.rotate(poly, -turn, origin=tuple(o)), M, M, origin=tuple(o)); x0, y0, x1, y1 = flat.bounds
        nx, ny = int((x1 - x0) / CELL) + 5, int((y1 - y0) / CELL) + 5; x0 -= 2 * CELL; y0 -= 2 * CELL
        gx, gy = np.meshgrid(x0 + (np.arange(nx) + 0.5) * CELL, y0 + (np.arange(ny) + 0.5) * CELL)
        c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
        def back(p):
            dx, dy = (p[:, 0] - o[0]) / M, (p[:, 1] - o[1]) / M; return np.stack([o[0] + dx * c - dy * s, o[1] + dx * s + dy * c], 1)
        P = self.feet(back(np.stack([gx.ravel(), gy.ravel()], 1))); z = self.at(P)
        if z is None: return None
        z = z.reshape(ny, nx); more = self.at(P, 'u').reshape(ny, nx)
        # Points without a label count where a building point close by is as high (the others are specks in the air).
        for _ in range(4):
            lo, hi = ndimage.minimum_filter(np.where(np.isfinite(z), z, 1e9), 5), ndimage.maximum_filter(np.where(np.isfinite(z), z, -1e9), 5)
            add = np.isnan(z) & np.isfinite(more) & (more > lo - 2) & (more < hi + 1.5) & (hi > -1e8)
            if not add.any(): break
            z[add] = more[add]
        low = self.at(P, 'g').reshape(ny, nx); open_ = np.isnan(z) & np.isfinite(low); z[open_] = low[open_]
        return flat, z, gx, gy, x0, y0, back

    def steps(self, poly, ground, M, record=0.0):
        """The building as flat steps, or None: no scan here, not built yet in May 2021, or too little of it seen."""
        got = self.look(poly, M)
        if got is None: return None
        flat, z, gx, gy, x0, y0, back = got; z = z - ground
        inside = shapely.contains_xy(flat, gx, gy); core = shapely.contains_xy(flat.buffer(-0.9), gx, gy)
        if core.sum() < 60: core = inside
        seen = core & np.isfinite(z); z = np.where(z < 1.8, 0, z)
        if (seen & (z > 0)).sum() < 40 or seen.sum() < 0.35 * core.sum(): return None
        fill = lambda val, ok: val[tuple(ndimage.distance_transform_edt(~ok, return_distances=False, return_indices=True))]
        # (Cranes, masts and birds: single cells far over all around them.)
        z, seen = hidden(np.where(seen, z, 0), seen, core); h = fill(z, seen); h = ndimage.median_filter(h, 5)
        if record > 12 and np.percentile(h[core], 98) < 0.8 * record: return None
        # Surfaces: cells that go on without a step of a meter.
        lab = surfaces(h, inside)
        size = inside.sum() * CELL ** 2; big = size > 350; close = 1.5 if h[core].max() < 40 else 2.5
        area = np.bincount(lab.ravel()); least = max(16, 0.01 * size) / CELL ** 2
        # (Without strips under two and a half meters wide: edges, parapets, half-hit walls.)
        ok = (lab > 0) & (area[lab] >= least); ok &= opened(np.where(ok, lab, 0), 5 if big else 3)
        if not ok.any(): return None
        lab = fill(lab, ok)
        # Each at its middle height; two that differ by less than a meter and a half are one.
        ids = np.unique(lab[inside]); mid = {i: float(np.median(h[(lab == i) & core])) if ((lab == i) & core).any() else 0.0 for i in ids}
        order = sorted(ids, key=lambda i: mid[i]); level, group = {}, []
        for i in order:
            if group and mid[i] - mid[group[0]] > close: self._level(level, group, mid, lab, inside); group = []
            group.append(i)
        self._level(level, group, mid, lab, inside)
        H = np.zeros_like(h);
        for i in np.unique(lab): H[lab == i] = level.get(i, 0)
        H = smooth(H, 7 if big else 5)
        out, put = [], []; tops = sorted({float(v) for v in np.unique(H[inside])}); mine = flat.area
        for t in tops:
            if t < 1.8: continue
            m = H >= t - 0.01; L, n = ndimage.label(m)
            for q in range(1, n + 1):
                w = L == q
                if not ((H == t) & w & inside).any(): continue
                for g in outline(w, x0, y0, 1.3 if big else 0.75):
                    g = shapely.make_valid(shapely.intersection(g, flat))
                    for p in getattr(g, 'geoms', [g]):
                        if p.geom_type != 'Polygon' or p.area < 12 or p.buffer(-0.9).is_empty: continue
                        # What covers all but slivers of the outline is the outline. A step stands on the one under it, and flush with it where nearly so.
                        if p.area > 0.985 * mine and flat.difference(p).buffer(-0.8).is_empty: p = flat
                        p = shapely.simplify(shapely.Polygon(p.exterior), 0.25)
                        under = max((o for o in put if o[1] < t and shapely.area(shapely.intersection(o[0], p)) > 0.6 * p.area), key=lambda o: o[1], default=None)
                        if under:
                            p = shapely.make_valid(shapely.intersection(shapely.make_valid(shapely.snap(p, under[0], 1.0)), under[0]))
                            p = max(getattr(p, 'geoms', [p]), key=lambda v: v.area)
                            if p.geom_type != 'Polygon' or p.area < 12 or p.buffer(-0.9).is_empty: continue
                            p = shapely.Polygon(p.exterior)
                        # (A high sliver is the wall of the tower next door.)
                        if p.area < 40 and t - (under[1] if under else 0) > 12: continue
                        put.append((p, t)); out.append((back(np.array(p.exterior.coords)), under[1] if under else 0.0, t))
        return out or None
    def around(self, poly, M):
        """The ground just outside an outline (meters above the sea), or None."""
        r = poly.buffer(4 / M).exterior if poly.geom_type == 'Polygon' else shapely.convex_hull(poly).buffer(4 / M).exterior
        z = self.at(self.feet(shapely.get_coordinates(shapely.line_interpolate_point(r, np.linspace(0, 1, 60), normalized=True))), 'g')
        return None if z is None or np.isfinite(z).sum() < 6 else float(np.nanmedian(z))
    def off(self, ps, poly, ground, M):
        """How much of a building (0 to 1) stands more than eight meters higher or lower in the scan than its parts say; 0 where the scan does not show it."""
        x0, y0, x1, y1 = poly.bounds; X, Y = np.meshgrid(np.linspace(x0, x1, 24), np.linspace(y0, y1, 24)); on = shapely.contains_xy(poly.buffer(-1.5 / M), X, Y); X, Y = X[on], Y[on]
        if len(X) < 12: return 0
        z = self.at(self.feet(np.stack([X, Y], 1)))
        if z is None or np.isfinite(z).mean() < 0.4: return 0
        high = np.zeros(len(X))
        for ring, lo, hi, *_ in ps: k = shapely.contains_xy(shapely.make_valid(shapely.Polygon(ring)), X, Y); high[k] = np.maximum(high[k], hi)
        ok = np.isfinite(z); return float((np.abs(z[ok] - ground - high[ok]) > 8).mean())
    def shape(self, poly, ground, M, record, lot):
        """The same for every part of an outline, as tiles.py builds it: [(ring, bottom, top, 0, 'flat')]; None where the scan cannot be right."""
        all_ = []
        for g in getattr(poly, 'geoms', [poly]):
            s = self.steps(g, ground, M, record)
            if s is None: return None
            all_ += s
        # (Glass roofs let the laser through: then most of a tower is missing.)
        plate = float(lot.get('bldgarea') or 0) * 0.0929 / max(1, float(lot.get('numfloors') or 1)); top = max(h for _, _, h in all_)
        if top > 45:
            high = sum(shapely.Polygon(r).area * M * M for r, lo, h in all_ if lo <= 0.5 * top < h)      # a cut through it, halfway up
            if high < max(min(150, 0.7 * poly.area * M * M), 0.23 * min(plate, poly.area * M * M)): return None
        return [(r, lo, h, 0, 'flat') for r, lo, h in all_]
    @staticmethod
    def _level(level, group, mid, lab, inside):
        n = np.array([((lab == i) & inside).sum() for i in group], float) + 1e-6; v = float((np.array([mid[i] for i in group]) * n).sum() / n.sum())
        for i in group: level[i] = round(v, 1)

def hidden(z, seen, core):
    """What a tower hides from the plane: a gap between high and low is as low as its low side, not as high as the tower."""
    L, n = ndimage.label(core & ~seen); z, seen = z.copy(), seen.copy()
    for q, box in enumerate(ndimage.find_objects(L), 1):
        box = tuple(slice(max(0, b.start - 2), b.stop + 2) for b in box); w = L[box] == q
        rim = ndimage.binary_dilation(w, np.ones((3, 3), bool)) & seen[box]
        if not rim.any(): continue
        v = z[box][rim]; lo, hi = np.percentile(v, 5), v.max()
        if hi - lo < 6: continue
        ok = rim & (z[box] <= lo + 0.35 * (hi - lo)); at = ndimage.distance_transform_edt(~ok, return_distances=False, return_indices=True)
        z[box] = np.where(w, z[box][tuple(at)], z[box]); seen[box] |= w
    return z, seen

def surfaces(h, inside):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    ny, nx = h.shape; id_ = np.arange(ny * nx).reshape(ny, nx); a, b = [], []
    for p, q, u, v in ((h[:, :-1], h[:, 1:], id_[:, :-1], id_[:, 1:]), (h[:-1], h[1:], id_[:-1], id_[1:])):
        m = np.abs(p - q) < 1.0; a.append(u[m]); b.append(v[m])
    a, b = np.concatenate(a), np.concatenate(b); _, l = connected_components(coo_matrix((np.ones(len(a), np.int8), (a, b)), (ny * nx, ny * nx)), directed=False)
    return l.reshape(ny, nx) + 1

def opened(lab, k):
    """The cells of each surface that a square of k by k cells inside it reaches."""
    lo = ndimage.minimum_filter(lab, k); hi = ndimage.maximum_filter(lab, k); whole = (lo == hi) & (lab > 0)
    return ndimage.binary_dilation(whole, np.ones((k, k), bool)) & (ndimage.maximum_filter(np.where(whole, lab, 0), k) == lab) & (lab > 0)

def smooth(H, k):
    """Straightens ragged edges: each cell takes the height that most of the k by k around it have."""
    v = np.unique(H)
    for _ in range(2):
        best = np.zeros(H.shape); out = H.copy()
        for t in v:
            n = ndimage.uniform_filter((H == t).astype(np.float32), k, mode='nearest'); m = n > best + 1e-6; best[m] = n[m]; out[m] = t
        H = out
    return H

def outline(w, x0, y0, tol):
    """The outlines of a set of cells, in meters: straight walls along the grid, small jogs taken out."""
    from rasterio import features
    out = []
    for g, _ in features.shapes(w.astype(np.uint8), mask=w, connectivity=4):
        r = np.array(g['coordinates'][0][:-1], float) * CELL + (x0, y0); out.append(square(r, tol))
    return [p for p in out if p is not None]

def square(r, tol):
    """A stair of cells as few straight walls: keeps long ones, and what runs aslant as one slanted wall."""
    p = shapely.Polygon(r); jog = 1.7 * tol
    if p.area < 9: return None
    q = shapely.simplify(p, tol)
    c = np.array(q.exterior.coords)[:-1]
    if len(c) < 4: return q
    # Lines: each wall by its direction (snapped to the grid when nearly along it) and its middle.
    E = []; W = [(b - a) for a, b in zip(c, np.roll(c, -1, 0))]; straight = [min(abs(v[0]), abs(v[1])) < 0.12 * max(abs(v[0]), abs(v[1])) for v in W]
    for i, (a, b) in enumerate(zip(c, np.roll(c, -1, 0))):
        # (A corner cut off by the smoothing is a corner.)
        if not straight[i] and np.hypot(*W[i]) < 5 * tol and straight[i - 1] and straight[(i + 1) % len(W)] and abs(W[i - 1] @ W[(i + 1) % len(W)]) < 0.3 * np.hypot(*W[i - 1]) * np.hypot(*W[(i + 1) % len(W)]): continue
        d = b - a; l = np.hypot(*d)
        if l < 1e-6: continue
        k = np.degrees(np.arctan2(d[1], d[0])); s = round(k / 90) * 90
        if abs(k - s) < 18 or l < 4 * tol: u = np.array([np.cos(np.radians(s)), np.sin(np.radians(s))]).round(9)
        else: u = d / l
        E.append([u, (a + b) / 2, l])
    ch = True
    while ch and len(E) > 4:
        ch = False
        for i in range(len(E)):
            a, b, c_ = E[i - 1], E[i], E[(i + 1) % len(E)]
            if a is not c_ and b[2] < jog and a[0] @ c_[0] > 0.999:       # a small step in a straight wall
                l = a[2] + c_[2]; m = (a[1] * a[2] + c_[1] * c_[2]) / l; new = [a[0], m, l]
                drop = {i % len(E), (i + 1) % len(E)}; j = (i - 1) % len(E); E = [new if q == j else e for q, e in enumerate(E) if q == j or q not in drop]; ch = True; break
            if a is not b and a[0] @ b[0] > 0.999:                        # two pieces of one wall
                l = a[2] + b[2]; m = (a[1] * a[2] + b[1] * b[2]) / l; j = (i - 1) % len(E); E = [([a[0], m, l] if q == j else e) for q, e in enumerate(E) if q != i]; ch = True; break
    pts = []
    for a, b in zip(E, E[1:] + E[:1]):
        x = a[0][0] * b[0][1] - a[0][1] * b[0][0]
        if abs(x) < 0.05: return q
        t = ((b[1] - a[1])[0] * b[0][1] - (b[1] - a[1])[1] * b[0][0]) / x; pts.append(a[1] + a[0] * t)
    if len(pts) < 3: return q
    s = shapely.Polygon(pts)
    return s if s.is_valid and 0.8 * p.area < s.area < 1.25 * p.area else q

if __name__ == '__main__':
    if sys.argv[1] == 'names': names(int(sys.argv[2]))
    if sys.argv[1] == 'fetch': fetch(sys.argv[2])
