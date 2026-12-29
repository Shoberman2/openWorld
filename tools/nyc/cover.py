"""Before step 4: what covers the ground, from the city's land cover map (laser survey of 2017, six inches a dot; read here at four feet).

  python cover.py <NYC_2017_LiDAR_LandCover.img> <x_y> ... | all        writes out/cover/<x>_<y>.npz

`ground`: 1024 x 1024 dots of the tile: 0 paved, 1 grass, 2 bare soil, 3 water, 9 not in the city. Under a tree it is what is nearest beside it.
`trees`: the crowns that no tree on record accounts for (gardens, woods, Central Park): x, y in tile steps, the crown's radius in tenths of a meter.
"""
import os, pickle, sys, time
import numpy as np, rasterio
from pyproj import Transformer
from rasterio.windows import Window
from scipy import ndimage as nd
from shape import EAST, NORTH, UNIT, Z
from tiles import OUT, meters

N = 2048
_back = Transformer.from_crs(4326, 2263, always_xy=True)

def lonlat(x, y):
    n = 2 ** Z * UNIT
    return x / n * 360 - 180, np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * y / n))))

def dots(src, tx, ty):
    """The tile's land cover, N x N, 0 where there is none."""
    k = 33; g = np.linspace(0, UNIT, k)
    lon, lat = lonlat(*(a.ravel() for a in np.meshgrid(tx * UNIT + g, ty * UNIT + g)))
    X, Y = _back.transform(lon - EAST, lat - NORTH)
    t = ~src.transform; col, row = t * (np.array(X), np.array(Y))
    at = (np.arange(N) + 0.5) / N * (k - 1); yy, xx = np.meshgrid(at, at, indexing='ij')
    C, R = (nd.map_coordinates(np.asarray(a).reshape(k, k), [yy, xx], order=1) for a in (col, row))
    c0, r0, c1, r1 = int(C.min()) - 1, int(R.min()) - 1, int(C.max()) + 2, int(R.max()) + 2
    a = src.read(1, window=Window(c0, r0, c1 - c0, r1 - r0), boundless=True, fill_value=0)
    return a[np.clip(R.astype(int) - r0, 0, a.shape[0] - 1), np.clip(C.astype(int) - c0, 0, a.shape[1] - 1)]

def erase(mask, px, py, r):
    """Takes round pieces of `r` dots out of the mask."""
    n = int(np.ceil(r)); oy, ox = np.mgrid[-n:n + 1, -n:n + 1]; keep = ox * ox + oy * oy <= r * r; ox, oy = ox[keep], oy[keep]
    X, Y = (px[:, None] + ox).ravel(), (py[:, None] + oy).ravel(); ok = (X >= 0) & (Y >= 0) & (X < N) & (Y < N)
    mask[Y[ok], X[ok]] = False

def spaced(x, y, d, gap):
    """Of these spots, best (`d`) first, those that keep `gap` from each other."""
    grid, out = {}, []
    for i in np.argsort(-d):
        a, b = int(x[i] // gap), int(y[i] // gap)
        if any((x[j] - x[i]) ** 2 + (y[j] - y[i]) ** 2 < gap * gap for u in (-1, 0, 1) for v in (-1, 0, 1) for j in grid.get((a + u, b + v), ())): continue
        grid.setdefault((a, b), []).append(i); out.append(i)
    return np.array(out, int)

def crowns(canopy, known, dot, rng):
    """Single trees that fill the canopy. `dot`: meters."""
    mask = nd.binary_opening(canopy, iterations=1)
    for r in range(2, 9):
        k = known[np.abs(known[:, 2] - r) < 0.5] if r > 2 else known[known[:, 2] < 2.5]
        if len(k): erase(mask, k[:, 0].astype(int), k[:, 1].astype(int), (r + 0.7) / dot)
    out = []
    for r, share in [(7, 0.6), (5.8, 0.8), (4.6, 0.9), (3.5, 1), (2.5, 1)]:
        D = nd.distance_transform_edt(mask) * dot; w = max(3, int(1.1 * r / dot) | 1)
        # The middles of single crowns, and in a closed wood a loose grid.
        y, x = np.nonzero((D >= 0.86 * r) & (D < 1.9 * r) & (D == nd.maximum_filter(D, size=w)))
        s = 1.72 * r / dot; gy, gx = np.mgrid[0:N / (s * 0.87), 0:N / s]; gx = (gx + 0.5 * (gy % 2)).ravel() * s + rng.uniform(-0.28, 0.28, gx.size) * s; gy = gy.ravel() * s * 0.87 + rng.uniform(-0.28, 0.28, gy.size) * s
        ok = (gx >= 0) & (gy >= 0) & (gx < N) & (gy < N); gx, gy = gx[ok].astype(int), gy[ok].astype(int); ok = (D[gy, gx] >= 1.0 * r) & (rng.random(len(gx)) < share)
        x, y = np.concatenate([x, gx[ok]]), np.concatenate([y, gy[ok]])
        if not len(x): continue
        i = spaced(x, y, np.minimum(D[y, x], 1.4 * r) + rng.random(len(x)) * 0.3 * r, 1.55 * r / dot); x, y = x[i], y[i]
        out.append(np.stack([x, y, np.minimum(D[y, x] * 1.05, r * rng.uniform(0.92, 1.12, len(x)))], 1)); erase(mask, x, y, r * 0.98 / dot)
    return np.concatenate(out) if out else np.zeros((0, 3))

def make(src, tx, ty, trees):
    a = dots(src, tx, ty)
    if not a.any(): return None
    dot = UNIT * meters(ty) / N
    # As wide as the app draws them (cityTree in nycThings.ts).
    T = trees.get((tx, ty), []); known = np.array([((x - tx * UNIT) / UNIT * N, (y - ty * UNIT) / UNIT * N, (1.8 + 13.5 * (1 - np.exp(-max(2, d) / 17))) / 2) for x, y, d, _ in T]).reshape(-1, 3)
    t = crowns(a == 1, known, dot, np.random.default_rng(tx * 99991 + ty))
    b = a[1::2, 1::2]; g = np.select([b == 2, b == 3, b == 4, b == 0], [1, 2, 3, 9], 0).astype(np.uint8)
    # Specks away, then what is beside the trees goes on under them.
    tree = b == 1
    if tree.any() and not tree.all():
        # (Paving reaches a few steps under a crown; farther in, a wood stands on its own soil, unless there is no green anywhere near.)
        paved, d = ~tree & (g == 0), dot * N / 1024
        dp = nd.distance_transform_edt(~paved) * d; dg, i = nd.distance_transform_edt(tree | paved, return_indices=True) if (~tree & ~paved).any() else (np.full(g.shape, 1e9), None)
        under = np.zeros_like(g) if i is None else g[i[0], i[1]]
        g = np.where(tree, np.where((dp <= 3) | (dg * d > 25) | (under == 9), 0, under), g)
    g = nd.median_filter(g, size=3)
    return g, np.stack([(t[:, 0] + 0.5) / N * UNIT, (t[:, 1] + 0.5) / N * UNIT, t[:, 2] * 10], 1).round().astype(int)

if __name__ == '__main__':
    src = rasterio.open(sys.argv[1], overview_level=2); _, trees = pickle.load(open(f'{OUT}/trees.pickle', 'rb')); center = pickle.load(open(f'{OUT}/center.pickle', 'rb'))
    T = [tuple(map(int, a.split('_'))) for a in sys.argv[2:]] if sys.argv[2:] != ['all'] else sorted(set(trees) | set(center))
    part = os.environ.get('PART')
    if part: i, n = map(int, part.split('/')); T = T[i::n]
    os.makedirs(f'{OUT}/cover', exist_ok=True)
    for x, y in T:
        t = time.time(); r = make(src, x, y, trees)
        if r is None: print(x, y, 'none', flush=True); continue
        np.savez_compressed(f'{OUT}/cover/{x}_{y}.npz', ground=r[0], trees=r[1]); print(x, y, 'trees', len(r[1]), 'of', len(trees.get((x, y), [])), np.bincount(r[0].ravel(), minlength=4)[:4] // 10486, round(time.time() - t, 1), 's', flush=True)
