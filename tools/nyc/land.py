"""Where the ground is not as the terrain tiles have it: pits that were open when they were surveyed (Hudson Yards, the World Trade Center)
and mounds that are gone. What the laser saw in 2021 (scan.py), less the terrain, for every dot of a terrain tile that is off by more than a
meter and a half: client/src/earth/land.json. Usage: land.py <folder for the terrain tiles>"""
import glob, json, os, pickle, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np, shapely
from PIL import Image
from scipy import ndimage
from shape import UNIT, Z, lonlat_units
from scan import Scan
OUT = os.environ.get('NYC_OUT', 'out'); KEEP = sys.argv[1]; S = Scan(); ZOOM = 13; os.makedirs(KEEP, exist_ok=True)

def terrain(t):
    f = f'{KEEP}/{ZOOM}_{t[0]}_{t[1]}.webp'
    if not os.path.exists(f):
        r = urllib.request.Request(f'https://tiles.mapterhorn.com/{ZOOM}/{t[0]}/{t[1]}.webp', headers={'User-Agent': 'Mozilla/5.0'}); open(f, 'wb').write(urllib.request.urlopen(r, timeout=60).read())
    a = np.asarray(Image.open(f).convert('RGB')).astype(float); return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768

def seen(t, n, layer='g'):
    """The ground of 2021 for every dot (or its roofs): the middle one of nine looks within it (NaN: a building, water, or not scanned)."""
    w = UNIT * 2 ** (Z - ZOOM); q = (np.arange(n * 3) + 0.5) / (n * 3); out = np.full((n * 3, n * 3), np.nan)
    for i in range(0, n * 3, 128):
        for j in range(0, n * 3, 128):
            X, Y = np.meshgrid((t[0] + q[j:j + 128]) * w, (t[1] + q[i:i + 128]) * w); z = S.at(S.feet(np.stack([X.ravel(), Y.ravel()], 1)), layer)
            if z is not None: out[i:i + 128, j:j + 128] = z.reshape(X.shape)
    v = out.reshape(n, 3, n, 3).swapaxes(1, 2).reshape(n, n, 9); few = np.isfinite(v).sum(-1) < 3
    with np.errstate(all='ignore'): m = np.nanmedian(np.where(few[..., None], 0, v), -1)
    m[few] = np.nan; return m

LINES = pickle.load(open(f'{OUT}/center.pickle', 'rb'))
def steep(t, a, e, lab, k):
    """Which spots would make a street steeper than it is: there the laser saw a deck above it (a viaduct, a building over a highway)."""
    w = UNIT * 2 ** (Z - ZOOM); n = a.shape[0]; bad = set(); step = w / n * 0.75; m = 40075016.686 * 0.757 / 2 ** ZOOM / w; L = {}; over = {}
    for i in (0, 1):
        for j in (0, 1):
            for q in LINES.get((t[0] * 2 + i, t[1] * 2 + j), []):
                if q[5] == 4: continue                                                       # a tunnel is not on the ground
                c = np.array(q[0], float); d = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; at = np.arange(0, d[-1], step)
                if len(at) < 3: continue
                x = (np.interp(at, d, c[:, 0]) / w - t[0]) * n - 0.5; y = (np.interp(at, d, c[:, 1]) / w - t[1]) * n - 0.5; f = lambda v: ndimage.map_coordinates(v, [y, x], order=1, mode='nearest')
                l = lab[np.clip(np.round(y).astype(int), 0, n - 1), np.clip(np.round(x).astype(int), 0, n - 1)]
                if not l.any(): continue
                if q[5] == 3:                                                                # nor is a bridge: what was seen is its deck
                    for v in set(l.tolist()) - {0}: over[v] = over.get(v, 0) + int((l == v).sum())
                    continue
                was = f(a); now = was + f(e); g = 2 * step * m; s0 = np.abs(was[2:] - was[:-2]) / g; s1 = np.abs(now[2:] - now[:-2]) / g
                for r in range(len(s1)):
                    for v in {l[r], l[r + 1], l[r + 2]} - {0}: L.setdefault(v, []).append((s0[r], s1[r]))
    for v, q in L.items():
        q = np.array(q); was, now = np.percentile(q, 95, axis=0)
        if now > 0.09 and now > was + 0.02: bad.add(v)
    return bad | {v for v, c in over.items() if c * 5 > 0.2 * (lab == v).sum()}

# A pit of 2021 is no pit any more where a building was finished since, or where the photo of 2024 shows one (looked at by hand: West 29th Street,
# West 30th Street, 11th Avenue at 40th Street).
FILLED = [(40.74592, -73.98751), (40.74670, -73.98937), (40.75953, -73.99860)]
LATE = {}
for L in pickle.load(open(f'{OUT}/new.pickle', 'rb')).values():
    for _, rec, g in L:
        if not 0 < float(rec['construction_year'] or 0) < 2020: c = g.centroid; k = UNIT * 2 ** (Z - ZOOM); LATE.setdefault((int(c.x // k), int(c.y // k)), []).append(g)
def filled(t, e):
    """The same without the pits that have been filled."""
    w = UNIT * 2 ** (Z - ZOOM); n = e.shape[0]; near = [g for i in (-1, 0, 1) for j in (-1, 0, 1) for g in LATE.get((t[0] + i, t[1] + j), [])]
    for la, lo in FILLED: x, y = lonlat_units(np.array([lo]), np.array([la])); near.append(shapely.Point(x[0], y[0]))
    lab, k = ndimage.label(e < -1, np.ones((3, 3)))
    if not k or not near: return e
    tree = shapely.STRtree([g.buffer((30 if g.geom_type == 'Point' else 8) / meters(t)) for g in near]); y, x = np.nonzero(lab); i, _ = tree.query(shapely.points((t[0] + (x + 0.5) / n) * w, (t[1] + (y + 0.5) / n) * w), predicate='intersects'); hit = lab[y[np.unique(i)], x[np.unique(i)]]
    on = np.bincount(hit, minlength=k + 1); size = np.bincount(lab.ravel(), minlength=k + 1); drop = [v for v in range(1, k + 1) if on[v] >= 6 or on[v] > 0.15 * size[v]]
    m = ndimage.binary_dilation(np.isin(lab, drop), np.ones((3, 3)), iterations=3) & (e < 0) & ~np.isin(lab, [v for v in range(1, k + 1) if v not in drop]); return np.where(m, 0, e)
def meters(t):
    """Meters on the ground per tile step."""
    return 40075016.686 * np.cos(np.arctan(np.sinh(np.pi * (1 - 2 * (t[1] + 0.5) / 2 ** ZOOM)))) / 2 ** Z / UNIT

def patch(t):
    a = terrain(t); n = a.shape[0]; g = seen(t, n)
    if np.isfinite(g).sum() < 200: return t, None
    d = g - a; ok = np.isfinite(d) & (g > 0.6); far = ok & (np.abs(d) > 1.5)
    # (A dot or two beside a wall is only the wall.) Under a building it is as around it.
    # (Where neither ground nor a roof was seen is water, or the shade of a tower: that only between dots that are off.)
    if not far.any(): return t, None
    house = np.isfinite(seen(t, n, 'b')) & ~np.isfinite(g)
    near = ndimage.binary_closing(far, iterations=5) & (house | far | ndimage.binary_closing(far)) & ~(ok & ~far); near = ndimage.binary_opening(near, np.ones((3, 3))); lab, k = ndimage.label(near)
    if not k: return t, None
    w = ndimage.gaussian_filter(np.where(far, 1.0, 0), 3); s = ndimage.gaussian_filter(np.where(far, d, 0), 3); e = np.where(far, d, np.where(w > 1e-3, s / np.maximum(w, 1e-3), 0))
    e = np.where(near, e, 0); e = np.where(near, ndimage.median_filter(e, 3), 0); e = np.where(np.abs(e) < 0.5, 0, e)
    e = filled(t, e); lab, k = ndimage.label(e != 0, np.ones((3, 3))); size = ndimage.sum(e != 0, lab, range(1, k + 1)) if k else []; bad = steep(t, a, e, lab, k)
    for v in bad: r = lab == v; y, x = np.argwhere(r).mean(0) / n + t[::-1]; print('  a deck', int(r.sum()), round(float(e[r].mean()), 1), round(float(np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * y / 2 ** ZOOM))))), 5), round(float(x / 2 ** ZOOM * 360 - 180), 5))
    return t, np.where(np.isin(lab, [v for v in range(1, k + 1) if size[v - 1] >= 12 and v not in bad]), e, 0)

T = sorted({(int(p.split('/')[-2]) >> 1, int(p.split('/')[-1].split('.')[0]) >> 1) for p in glob.glob(f'{OUT}/tiles/*/*.bin.gz')}); out = {}; dots = 0; area = 0
def put(z, t, e):
    """[steps to the next dot, how many in a row, their heights in tenths of a meter]"""
    v = np.round(e.ravel() * 10).astype(int); i = np.flatnonzero(v); at = 0; row = []
    for run in np.split(i, np.flatnonzero(np.diff(i) > 1) + 1): row += [int(run[0] - at), len(run), *np.diff(v[run], prepend=0).tolist()]; at = run[-1] + 1
    out[f'{z}/{t[0]}/{t[1]}'] = row
half = {}
with ThreadPoolExecutor(4) as ex: list(ex.map(terrain, T))
for t in T:
    t, e = patch(t)
    if e is None or not e.any(): continue
    n = e.shape[0]; dots += (e != 0).sum(); put(ZOOM, t, e); low = e.reshape(n // 2, 2, n // 2, 2).mean((1, 3)); h = half.setdefault((t[0] >> 1, t[1] >> 1), np.zeros((n, n))); h[(t[1] & 1) * n // 2:][:n // 2, (t[0] & 1) * n // 2:][:, :n // 2] = low
    print(t, 'dots', int((e != 0).sum()), 'up to', round(float(e.max()), 1), 'down to', round(float(e.min()), 1), flush=True)
for t, e in half.items(): put(ZOOM - 1, t, np.where(np.abs(e) < 0.3, 0, e))
f = os.path.join(os.path.dirname(__file__), '../../client/src/earth/land.json'); json.dump(out, open(f, 'w'), separators=(',', ':')); print('dots', dots, 'KB', os.path.getsize(f) // 1024)
