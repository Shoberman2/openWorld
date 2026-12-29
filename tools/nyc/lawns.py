"""After cover.py: the lawns its survey of 2017 does not know. It has artificial turf as paving, and what was laid out since then (parks on old piers,
the lawn of the United Nations) as the building site it was. What OpenStreetMap says is grass or a playing field, and is paved in the survey, is looked at in the
city's aerial photo of 2024, and only what is not gray there becomes grass. Trees that stand in new parks come from the laser scan of 2021 (scan.py), where it is here.

  python lawns.py osm                  the map's lawns, fields and parks -> data/lawns/*.json
  python lawns.py <x_y> ... | all      puts them into out/cover/<x>_<y>.npz (what was there before stays in it, so it can run again); then `ways.py make` those tiles

The photo was taken before the trees had leaves: turf is clearly green in it, a winter lawn is brown. Measured on fields whose surface is on the map (medians; the
middle eight tenths): green over red is 0.08 to 0.26 of the brightness on turf and -0.07 to 0.12 on asphalt; a lawn is told from stone by its yellow, 0 to 0.18.
"""
import io, json, math, os, sys, time, urllib.parse, urllib.request
import concurrent.futures as cf
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from shape import UNIT, Z
from tiles import OUT, meters
DATA = os.environ.get('NYC_DATA', 'data'); N = 1024; BOX = '40.49,-74.27,40.93,-73.69'; AGENT = {'User-Agent': 'city-model-build/1.0'}
PHOTO = 'https://tiles.arcgis.com/tiles/yG5s3afENB5iO9fj/arcgis/rest/services/NYC_Orthos_2024/MapServer/tile/17/{y}/{x}'
ASK = {'fields': f'way[leisure=pitch]({BOX});way[golf]({BOX});',
       'lawns': ''.join(f'{t}[landuse~"^(grass|recreation_ground|village_green|meadow)$"]({BOX});{t}[leisure=garden]({BOX});{t}[natural=grassland]({BOX});' for t in ('way', 'relation')),
       'water': f'way[natural=water]({BOX});relation[natural=water]({BOX});way[leisure=swimming_pool]({BOX});way[amenity=fountain]({BOX});',
       'parks': f'way[leisure=park]({BOX});relation[leisure=park]({BOX});'}
FIELD = {'soccer', 'american_football', 'baseball', 'softball', 'cricket', 'rugby', 'lacrosse', 'field_hockey', 'football', 'ultimate', 'multi', 'gaelic_games', 'golf'}
GREENS = {'driving_range', 'fairway', 'green', 'tee', 'rough'}
# Looked at by hand, and no lawn: a gravel lot in Flushing Meadows, the guard of the swing bridge at 155th Street. (Place and meters around it.)
NOT = [(40.75056, -73.83392, 75), (40.82849, -73.93393, 70)]
HARD = {'gravel', 'fine_gravel', 'paving_stones', 'wood', 'compacted', 'ground', 'sett', 'asphalt', 'concrete', 'paved', 'acrylic', 'dirt', 'sand', 'clay', 'hard', 'tartan', 'rubber'}

def osm():
    os.makedirs(f'{DATA}/lawns', exist_ok=True)
    for k, q in ASK.items():
        for _ in range(6):
            try:
                r = urllib.request.urlopen(urllib.request.Request('https://overpass-api.de/api/interpreter', data=urllib.parse.urlencode({'data': f'[out:json][timeout:80];({q});out geom;'}).encode(), headers=AGENT), timeout=90).read(); n = len(json.loads(r)['elements'])
                if n: open(f'{DATA}/lawns/{k}.json', 'wb').write(r); print(k, n, flush=True); break
            except OSError as e: print(k, e, flush=True)
            time.sleep(8)

def dot(p, tx, ty):
    n = 2 ** Z; return ((p['lon'] + 180) / 360 * n - tx) * N, ((1 - math.asinh(math.tan(math.radians(p['lat']))) / math.pi) / 2 * n - ty) * N

def rings(lines):
    """Rings, also of borders that are mapped in pieces."""
    out = [r for r in lines if r[0] == r[-1]]; rest = [list(r) for r in lines if r[0] != r[-1]]
    while rest:
        r = rest.pop()
        while r[0] != r[-1]:
            i = next((i for i, q in enumerate(rest) if r[-1] in (q[0], q[-1])), None)
            if i is None: break
            q = rest.pop(i); r += (q if q[0] == r[-1] else q[::-1])[1:]
        if r[0] == r[-1]: out.append(r)
    return out

def shapes(k):
    """Kind, tags and rings (outer, holes) of everything on the map, with the tiles it touches."""
    out = {}
    for e in json.load(open(f'{DATA}/lawns/{k}.json'))['elements']:
        outer, holes = ([e['geometry']], []) if e.get('geometry') else (rings([m['geometry'] for m in e.get('members', []) if m.get('role') == w and m.get('geometry')]) for w in ('outer', 'inner'))
        for r in outer:
            if len(r) < 4 or r[0] != r[-1]: continue
            q = [dot(p, 0, 0) for p in r]; x = [p[0] // N for p in q]; y = [p[1] // N for p in q]
            for i in range(int(min(x)), int(max(x)) + 1):
                for j in range(int(min(y)), int(max(y)) + 1): out.setdefault((i, j), []).append((e.get('tags', {}), r, holes))
    return out

def fill(r, holes, tx, ty):
    """The dots inside, as a small picture and where it lies in the tile."""
    P = [dot(p, tx, ty) for p in r]; a, b = [max(0, int(min(p[i] for p in P))) for i in (0, 1)]; c, d = [min(N, int(max(p[i] for p in P)) + 2) for i in (0, 1)]
    if c <= a or d <= b: return None
    im = Image.new('L', (c - a, d - b)); w = ImageDraw.Draw(im); w.polygon([(x - a - 0.5, y - b - 0.5) for x, y in P], fill=1)
    for h in holes:
        if len(h) > 2: w.polygon([(x - a - 0.5, y - b - 0.5) for x, y in (dot(p, tx, ty) for p in h)], fill=0)
    return np.asarray(im) > 0, slice(b, d), slice(a, c)

def photo(x, y):
    f = f'{DATA}/lawns/photo/{x}_{y}.jpg'
    if not os.path.exists(f):
        for k in range(4):
            try: b = urllib.request.urlopen(urllib.request.Request(PHOTO.format(x=x, y=y), headers=AGENT), timeout=20).read(); Image.open(io.BytesIO(b)).load(); break
            except Exception:
                if k == 3: return None
                time.sleep(1 + k)
        open(f + f'.{os.getpid()}', 'wb').write(b); os.rename(f + f'.{os.getpid()}', f)
    return np.asarray(Image.open(f).convert('RGB').resize((128, 128), Image.BOX), np.float32)

def colors(tx, ty, need):
    """The photo in the tile's own dots, where they are needed (else nan)."""
    A = np.full((N, N, 3), np.nan, np.float32); todo = [(i, j) for i in range(8) for j in range(8) if need[j * 128:j * 128 + 128, i * 128:i * 128 + 128].any()]
    with cf.ThreadPoolExecutor(4) as x:
        for (i, j), p in zip(todo, x.map(lambda q: photo(tx * 8 + q[0], ty * 8 + q[1]), todo)):
            if p is not None: A[j * 128:j * 128 + 128, i * 128:i * 128 + 128] = p
    return A

def make(tx, ty, F, L, P, W, new_trees):
    f = f'{OUT}/cover/{tx}_{ty}.npz'; C = dict(np.load(f)); g = C.get('ground0', C['ground']).copy(); t0 = C.get('trees0', C['trees']); per = meters(ty) * UNIT / N; area = per * per
    # (0 paved, 1 grass, 2 soil, 3 water, 9 not in the city.)
    bare = (g == 0) | (g == 2) | (g == 3); look = []; hard = np.zeros((N, N), bool)
    play = np.zeros((N, N), bool)
    for tags, r, h in F.get((tx, ty), []):
        q = fill(r, h, tx, ty)
        if q is None: continue
        m, b, a = q; play[b, a] |= m & (tags.get('leisure') == 'pitch'); sports = set(tags.get('sport', '').split(';')); surface = tags.get('surface', '')
        if tags.get('golf') in GREENS or (tags.get('leisure') == 'pitch' and sports & FIELD and surface not in HARD): kind = 'turf' if surface in ('grass', 'artificial_turf', 'synthetic_turf') else 'field'
        elif tags.get('leisure') == 'pitch': hard[b, a] |= m; continue
        else: continue
        look.append((kind, m, b, a))
    for tags, r, h in L.get((tx, ty), []):
        q = fill(r, h, tx, ty)
        if q is not None and tags.get('surface') not in HARD: look.append(('garden' if tags.get('leisure') == 'garden' else 'lawn', *q))
    look = [(k, m, b, a) for k, m, b, a in look if (m & bare[b, a]).sum() * area > 60 and (m & bare[b, a]).sum() > 0.3 * m.sum()]
    park = np.zeros((N, N), bool)
    for tags, r, h in P.get((tx, ty), []):
        q = fill(r, h, tx, ty)
        if q is not None: park[q[1], q[2]] |= q[0]
    for tags, r, h in W.get((tx, ty), []):
        q = fill(r, h, tx, ty)
        # (Ponds and pools: the rivers go on under the piers.)
        if q is not None and q[0].sum() * area < 30000 and tags.get('water') not in ('river', 'harbour', 'bay'): hard[q[1], q[2]] |= q[0]
    need = nd.binary_opening(park & bare & (g != 3), iterations=3)
    for _, m, b, a in look: need[b, a] |= m
    told = {}
    if need.any():
        A = colors(tx, ty, need); V = np.nansum(A, 2) / 3 + 1e-3; green = nd.uniform_filter(np.nan_to_num((A[..., 1] - A[..., 0]) / V), 3); yellow = nd.uniform_filter(np.nan_to_num(((A[..., 0] + A[..., 1]) / 2 - A[..., 2]) / V), 3); there = ~np.isnan(A[..., 0]); now = np.zeros((N, N), bool)
        for k, m, b, a in look:
            m = m & there[b, a]
            if not m.any(): continue
            G, Y, B = (np.median(q[b, a][m]) for q in (green, yellow, V)); turf = G > 0.07 and Y > (-0.12 if G < 0.17 else -0.24) and B > 55; lawn = Y > 0.05 and B < 150
            good = {'turf': (turf or lawn or Y > 0) and G > -0.25, 'field': turf or (Y > 0.1 and B < 140), 'lawn': turf or lawn, 'garden': turf or lawn}[k]; told[k, bool(good)] = told.get((k, bool(good)), 0) + 1
            if not good: continue
            # In a garden and on a lawn the paths and roads stay: they are brighter, or gray in the sun.
            # (Nor is the red track around a field, where the map has both as one.)
            now[b, a] |= m & (green[b, a] > -0.25) if k in ('turf', 'field') else m & (((V[b, a] < 1.22 * B) & ((yellow[b, a] > max(0.02, Y - 0.09)) | (V[b, a] < 0.85 * B))) | (green[b, a] > 0.07))
        # In the rest of the parks only what is plainly turf, and not the painted border of a tennis court.
        court = nd.binary_dilation(hard, iterations=5)
        plain = nd.binary_opening(park & bare & (g != 3) & there & ~court & (((green > 0.1) & (yellow > -0.08)) | ((green > 0.2) & (yellow > -0.22))) & (V > 55), iterations=3); lab, n = nd.label(plain)
        if n: size = nd.sum(plain, lab, range(1, n + 1)) * area; plain = np.isin(lab, 1 + np.flatnonzero(size > 250)); now |= plain; told['park'] = int((size > 250).sum())
        # (Bare soil in the survey is the sand of a baseball field, unless it is turf by now.)
        for la, lo, far in NOT: x, y = dot({'lat': la, 'lon': lo}, tx, ty); Y, X = np.ogrid[:N, :N]; now &= np.hypot(X - x, Y - y) * per > far
        now &= bare & ~hard & ((g != 2) | (green > 0.07)); now = nd.binary_closing(nd.binary_opening(now), iterations=1) & bare & (g != 2) | (now & (g == 2)); g[now] = 1; told['m2'] = int(now.sum() * area)
    t = t0
    if new_trees is not None:
        more = new_trees(tx, ty, park, t0)
        # (On a playing field stands no tree: that is the edge of a bridge or a net.)
        more = more[~play[np.clip(more[:, 1] * N // UNIT, 0, N - 1), np.clip(more[:, 0] * N // UNIT, 0, N - 1)]] if len(more) else more
        if len(more): t = np.concatenate([t0, more]); told['trees'] = len(more)
    np.savez_compressed(f, ground=g, trees=t, ground0=C.get('ground0', C['ground']), trees0=t0); return told

def scanned():
    """Crowns of trees in the scan of 2021 that no list has and the survey of 2017 did not see, in parks."""
    import pickle
    if not os.path.isdir(f'{OUT}/scan'): return None
    from scan import Scan
    from cover import crowns
    S = Scan(); _, known = pickle.load(open(f'{OUT}/trees.pickle', 'rb'))
    def find(tx, ty, park, t0):
        if not park.any(): return np.zeros((0, 3), int)
        j, i = np.nonzero(park); step = UNIT / N; tall = np.zeros((N, N), np.float32); tall[j, i] = S.of(S.feet(np.c_[tx * UNIT + (i + 0.5) * step, ty * UNIT + (j + 0.5) * step].astype(float)), 'leaf')
        leaf = tall > 2.5
        if not leaf.any(): return np.zeros((0, 3), int)
        # Only where there was no tree near in 2017 and none is on a list.
        was = np.zeros((N, N), bool); T = np.array([(x - tx * UNIT, y - ty * UNIT) for x, y, *_ in known.get((tx, ty), [])] + t0[:, :2].tolist(), float).reshape(-1, 2) / step
        was[np.clip(T[:, 1].astype(int), 0, N - 1), np.clip(T[:, 0].astype(int), 0, N - 1)] = True; per = meters(ty) * step; far = nd.distance_transform_edt(~was) * per > 9 if len(T) else np.ones((N, N), bool)
        c = nd.binary_opening(leaf & far); big = np.repeat(np.repeat(c, 2, 0), 2, 1); q = crowns(big, np.zeros((0, 3)), per / 2, np.random.default_rng(tx * 99991 + ty))
        return np.stack([(q[:, 0] + 0.5) / 2 * step, (q[:, 1] + 0.5) / 2 * step, q[:, 2] * 10], 1).round().astype(int) if len(q) else np.zeros((0, 3), int)
    return find

if __name__ == '__main__':
    if sys.argv[1:] == ['osm']: osm(); sys.exit()
    os.makedirs(f'{DATA}/lawns/photo', exist_ok=True); F, L, P, W = (shapes(k) for k in ('fields', 'lawns', 'parks', 'water')); T = scanned()
    A = sorted(tuple(map(int, f[:-4].split('_'))) for f in os.listdir(f'{OUT}/cover') if f.endswith('.npz')) if sys.argv[1:] == ['all'] else [tuple(map(int, a.split('_'))) for a in sys.argv[1:]]
    part = os.environ.get('PART')
    if part: i, n = map(int, part.split('/')); A = A[i::n]
    for x, y in A: print(x, y, make(x, y, F, L, P, W, T), flush=True)
