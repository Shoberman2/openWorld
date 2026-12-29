"""How high the elevated railways really run: every track the map has on a structure, along its whole length, from the laser survey of 2014.

  python rails.py points     fetches the survey's points beside those tracks (about 1 GB passes through, 60 MB stay in out/)
  python rails.py heights    works out the heights and writes client/src/earth/build/nyc-rails.json

The tracks: client/public/nyc/map (tools/nyc/map.mjs), as the app draws them. The points: USGS 3DEP, NY_NewYorkCity (2014), which lies open
in Amazon's bucket usgs-lidar-public as an "entwine point tile", coarse levels first: the levels taken here have a point about every 0.7 m.
Heights are meters over the sea (NAVD 88). Needs numpy, scipy, pillow, laspy and lazrs.
"""
import concurrent.futures as cf, gzip, io, json, math, os, sys, urllib.request
from collections import defaultdict
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); CLIENT = os.environ.get('NYC_CLIENT', f'{HERE}/../../client'); MAP = f'{CLIENT}/public/nyc/map'; OUT = os.environ.get('NYC_OUT', 'out')
SURVEY = 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/NY_NewYorkCity/'; LEVEL = 8
E = 4096; WORLD = 40075016.686; UNIT = WORLD / 2 ** 14 / E   # one unit of a map tile, in the map's meters
real = lambda v: UNIT * np.cos(np.arctan(np.sinh(np.pi * (1 - 2 * np.asarray(v) / E / 2 ** 14))))   # ... and in real ones, at a height `v` of the map

def varint(b, i):
    r = s = 0
    while True:
        c = b[i]; i += 1; r |= (c & 127) << s; s += 7
        if c < 128: return r, i
def fields(b):
    i = 0
    while i < len(b):
        k, i = varint(b, i)
        if k & 7 == 2: n, i = varint(b, i); yield k >> 3, b[i:i + n]; i += n
        elif k & 7 == 0: v, i = varint(b, i); yield k >> 3, v
        elif k & 7 == 5: yield k >> 3, b[i:i + 4]; i += 4
        else: yield k >> 3, b[i:i + 8]; i += 8
def packed(b):
    i, out = 0, []
    while i < len(b): v, i = varint(b, i); out.append(v)
    return out
zig = lambda v: (v >> 1) ^ -(v & 1)
def clip(p):
    """The parts of a line inside its own tile (as clipLine of the app does it)."""
    out, run = [], []
    for a, b in zip(p, p[1:]):
        t0, t1, d = 0.0, 1.0, (b[0] - a[0], b[1] - a[1])
        for q, c in ((-d[0], a[0]), (d[0], E - a[0]), (-d[1], a[1]), (d[1], E - a[1])):
            if q == 0:
                if c < 0: t0, t1 = 1, 0
            elif q < 0: t0 = max(t0, c / q)
            else: t1 = min(t1, c / q)
        if t0 > t1:
            if len(run) > 1: out.append(run)
            run = []; continue
        u, v = [(a[0] + d[0] * t, a[1] + d[1] * t) for t in (t0, t1)]
        if not run: run = [u]
        run.append(v)
        if t1 < 1: out.append(run); run = []
    return out + ([run] if len(run) > 1 else [])
def lines():
    """Every railway line of the map: (kind of structure, layer, stone or steel, points in units of the whole map)."""
    out = []
    for t in sorted({t.rstrip('w') for t in json.load(open(f'{CLIENT}/public/nyc/tiles.json'))}):
        f = f'{MAP}/v/14/{t}.gz'; tx, ty = map(int, t.split('/'))
        if not os.path.exists(f): continue
        for k, layer in fields(gzip.open(f).read()):
            if k != 3: continue
            L = list(fields(layer))
            if next(v for q, v in L if q == 1) != b'transportation': continue
            keys = [v.decode() for q, v in L if q == 3]; vals = []
            for q, v in L:
                if q == 4: w, x = next(iter(fields(v))); vals.append(x.decode() if w == 1 else zig(x) if w == 6 else x)
            for q, v in L:
                if q != 2: continue
                F = dict(fields(v)); T = packed(F.get(2, b'')); p = {keys[a]: vals[b] for a, b in zip(T[::2], T[1::2])}
                if p.get('class') not in ('rail', 'transit') or F.get(3) != 2: continue
                g, i, x, y, run = packed(F[4]), 0, 0, 0, []
                parts = []
                while i < len(g):
                    c, n = g[i] & 7, g[i] >> 3; i += 1
                    for _ in range(n):
                        x += zig(g[i]); y += zig(g[i + 1]); i += 2
                        if c == 1: run = []; parts.append(run)
                        run.append((x, y))
                for r in parts:
                    for c in clip(r):
                        c = np.array(c) + (tx * E, ty * E); c = c[np.r_[True, np.any(np.diff(c, axis=0) != 0, axis=1)]]
                        if len(c) > 1: out.append((p.get('brunnel', ''), int(p.get('layer', 0)), p['class'], c))
    return out
def along(p, step):
    """Points every `step` real meters at the most along a line, and how far along they are."""
    k = float(real(p[0, 1])); d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))] * k; n = max(1, math.ceil(d[-1] / step)); s = np.unique(np.r_[np.linspace(0, d[-1], n + 1)])
    return np.c_[np.interp(s, d, p[:, 0]), np.interp(s, d, p[:, 1])], s

# ---------------------------------------------------------------- 1: the points
def get(path):
    for k in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(SURVEY + path, headers={'User-Agent': 'city-model-build/1.0'}), timeout=40).read()
        except Exception as e: err = e
    raise err
def points():
    import laspy
    from scipy.spatial import cKDTree
    P = np.concatenate([along(p, 3)[0] for b, _, _, p in lines() if b == 'bridge']); X = np.c_[P[:, 0] * UNIT - WORLD / 2, WORLD / 2 - P[:, 1] * UNIT]; tree = cKDTree(X); far = 5.2 / math.cos(math.radians(40.7))
    x0, y0, _, x1, _, _ = json.loads(get('ept.json'))['bounds']; W = x1 - x0
    want = [set() for _ in range(LEVEL + 1)]
    for D in range(LEVEL + 1):
        for dx in (-far, far):
            for dy in (-far, far): want[D] |= set(map(tuple, np.floor((X + (dx - x0, dy - y0)) / (W / 2 ** D)).astype(int).tolist()))
    pages, nodes = ['0-0-0-0'], []
    with cf.ThreadPoolExecutor(12) as ex:
        while pages:
            more = []
            for h in ex.map(lambda p: json.loads(get(f'ept-hierarchy/{p}.json')), pages):
                for q, c in h.items():
                    D, a, b, _ = map(int, q.split('-'))
                    if D <= LEVEL and (a, b) in want[D]: (more if c == -1 else nodes).append(q)
            pages = more
        nodes = sorted(set(nodes)); print(len(P), 'spots,', len(nodes), 'pieces of the survey', flush=True)
        def read(q):
            l = laspy.read(io.BytesIO(get(f'ept-data/{q}.laz'))); x, y = np.asarray(l.x), np.asarray(l.y)
            a = np.floor((np.c_[x, y] - (x0, y0)) / (W / 2 ** 11)).astype(int); m = near[a[:, 0].clip(0, 2047), a[:, 1].clip(0, 2047)]
            if not m.any(): return np.zeros((0, 3), 'f4')
            x, y, z = x[m], y[m], np.asarray(l.z)[m]; ok = np.isfinite(tree.query(np.c_[x, y], distance_upper_bound=far)[0])
            return np.c_[(x[ok] + WORLD / 2) / UNIT, (WORLD / 2 - y[ok]) / UNIT, z[ok]]
        near = np.zeros((2048, 2048), bool); c = np.floor((X - (x0, y0)) / (W / 2 ** 11)).astype(int)
        for i in (-1, 0, 1):
            for j in (-1, 0, 1): near[(c[:, 0] + i).clip(0, 2047), (c[:, 1] + j).clip(0, 2047)] = True
        out = []
        for i, r in enumerate(ex.map(read, nodes)):
            out.append(r)
            if i % 300 == 299: print(i + 1, sum(map(len, out)), flush=True)
    Q = np.concatenate(out); np.save(f'{OUT}/rails-points.npy', Q); print(len(Q), 'points kept')

# ---------------------------------------------------------------- 2: the heights
STEP = 8; BIN = 0.25; GRADE = 0.05
STEEP = 0.053   # what the finished heights keep to (the elevated lines climb 6% at the most; the table rounds)
UP = 0.05       # the table counts heights in steps of this (m); nyc-rails.ts has the same
class Ground:
    """The ground as the app has it (client/src/earth/dem.ts: the terrain tiles of zoom 13)."""
    def __init__(self): self.t = {}
    def tile(self, x, y):
        from PIL import Image
        if (x, y) not in self.t:
            f = f'{MAP}/dem/13/{x}/{y}.webp'; f = f if os.path.exists(f) else f[:-5]
            a = np.asarray(Image.open(f).convert('RGB')).astype('f4') if os.path.exists(f) else np.zeros((512, 512, 3), 'f4') + (128, 0, 0)
            self.t[x, y] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        return self.t[x, y]
    def at(self, P):
        g = np.asarray(P) / (2 * E) * 512 - 0.5; i = np.floor(g).astype(int); f = g - i; out = np.zeros(len(g))
        for a in (0, 1):
            for b in (0, 1):
                c = i + (a, b); w = np.where(a, f[:, 0], 1 - f[:, 0]) * np.where(b, f[:, 1], 1 - f[:, 1]); t = c // 512; v = np.zeros(len(g))
                for x, y in set(map(tuple, t.tolist())): m = (t[:, 0] == x) & (t[:, 1] == y); v[m] = self.tile(x, y)[c[m, 1] - y * 512, c[m, 0] - x * 512]
                out += w * v
        return out

def heights():
    from scipy.spatial import cKDTree
    from scipy.optimize import linprog
    from scipy.sparse import coo_matrix, hstack, vstack
    from scipy.sparse.linalg import spsolve
    from scipy.sparse.csgraph import connected_components, dijkstra
    L = lines(); up = [(max(1, l), c, p) for b, l, c, p in L if b == 'bridge']; k = float(real(np.mean([p[:, 1].mean() for _, _, p in up])))
    # Every track as a row of spots, 8 m apart. The ends of the pieces that touch are one and the same.
    S, first = [], []; layer, cls, tan = [], [], []
    for l, c, p in up:
        q, s = along(p, STEP); first.append(sum(map(len, S))); S.append(q); layer += [l] * len(q); d = np.gradient(q, axis=0) if len(q) > 1 else np.ones((1, 2)); tan.append(d / np.maximum(1e-9, np.hypot(*d.T))[:, None])
    X, T, layer = np.concatenate(S), np.concatenate(tan), np.array(layer); n = len(X); same = np.arange(n)
    def root(i):
        while same[i] != i: same[i] = same[same[i]]; i = same[i]
        return i
    ends = np.array([j for f, q in zip(first, S) for j in (f, f + len(q) - 1)]); near = cKDTree(X[ends])
    for a, b in near.query_pairs(1.2 / k): same[root(ends[a])] = root(ends[b])
    node = np.array([root(i) for i in range(n)]); ids, node = np.unique(node, return_inverse=True); N = len(ids); XN = X[ids]
    print(len(up), 'pieces,', round(sum(along(p, 1e9)[1][-1] for _, _, p in up) / 1000), 'km,', N, 'spots')
    ground = Ground().at(X)
    # What the laser saw around each spot: within 6 m along the track and 2.4 m beside it, sorted by height.
    Q = np.load(f'{OUT}/rails-points.npy'); tree = cKDTree(Q[:, :2]); H = np.zeros((n, 200), 'f4'); low = ground - 4; Z = [None] * n
    for a in range(0, n, 4000):
        for i, r in zip(range(a, min(n, a + 4000)), tree.query_ball_point(X[a:a + 4000], 6.5 / k, workers=4)):
            r = np.array(r, int); d = (Q[r, :2] - X[i]) * k; z = Q[r, 2][(np.abs(d @ T[i]) < 6) & (np.abs(d[:, 0] * T[i, 1] - d[:, 1] * T[i, 0]) < 2.4)]; Z[i] = np.sort(z)
            h = np.bincount(np.clip(((z - low[i]) / BIN).astype(int), 0, 199), minlength=200)[:200]; H[i] = h; H[i, [0, 199]] = 0
    # (A level counts for as much as is on it, not on the street below: the ground itself only where the line has come down to it.)
    F = (H + np.roll(H, 1, 1) + np.roll(H, -1, 1)); F = np.minimum(1, F / np.maximum(12, 0.45 * H.sum(1))[:, None])
    # Which level the track is on: along each run of pieces the row of levels with the most on them that never climbs more than 5%.
    piece = np.repeat(np.arange(len(S)), [len(q) for q in S]); h0 = np.full(n, np.nan); solved = np.zeros(n, bool); bend = 0.10
    at_end = defaultdict(list)
    for i, (f, q) in enumerate(zip(first, S)): at_end[node[f]].append((i, 0)); at_end[node[f + len(q) - 1]].append((i, 1))
    left = set(range(len(S))); runs = []
    def onward(i, e):
        """The piece that goes on from an end of piece i in the same direction."""
        f, q = first[i], S[i]; j = f if e == 0 else f + len(q) - 1; d = -T[j] if e == 0 else T[j]; best = None
        for m, u in at_end[node[j]]:
            if m == i or m not in left: continue
            g = first[m] if u == 0 else first[m] + len(S[m]) - 1; c = float((T[g] if u == 0 else -T[g]) @ d)
            if c > 0.8 and (best is None or c > best[0]): best = (c, m, u)
        return best
    for i in sorted(left, key=lambda i: (-up[i][0], -len(S[i]))):
        if i not in left: continue
        left.discard(i); run = [(i, False)]
        while (b := onward(run[-1][0], 0 if run[-1][1] else 1)): left.discard(b[1]); run.append((b[1], b[2] == 1))
        while (b := onward(run[0][0], 1 if run[0][1] else 0)): left.discard(b[1]); run.insert(0, (b[1], b[2] == 0))
        runs.append(run)
    runs.sort(key=lambda r: -max(up[i][0] for i, _ in r)); done = cKDTree(X)
    # (Twice: the second time every track above is known.)
    for run in runs + runs:
        J = np.concatenate([np.arange(first[i], first[i] + len(S[i]))[::-1 if back else 1] for i, back in run]); m = len(J); base = low[J].min(); W = int((low[J].max() - base) / BIN) + 201; V = np.zeros((m, W), 'f4')
        for r, j in enumerate(J):
            o = int(round((low[j] - base) / BIN)); v = F[j].copy(); c = np.arange(200) * BIN - 4; v[c < 2.2] *= 0.35; v -= 0.004 * np.maximum(0, c)
            # (Under another track that is already found nothing above that one counts.)
            for u in done.query_ball_point(X[j], 4 / k):
                if solved[u] and layer[u] > layer[j]: v[low[j] + np.arange(200) * BIN > h0[u] - 4] = -0.5
            V[r, o:o + 200] = v
        cost, back = V[0].copy(), []
        for r in range(1, m):
            C = np.stack([np.concatenate([np.full(max(0, d), -1e9), cost[max(0, -d):W - max(0, d)], np.full(max(0, -d), -1e9)]) - bend * abs(d) for d in (-2, -1, 0, 1, 2)]); b = C.argmax(0); back.append(b); cost = C[b, np.arange(W)] + V[r]
        c = int(cost.argmax()); way = [c]
        for b in back[::-1]: c -= (-2, -1, 0, 1, 2)[b[c]]; way.append(c)
        h0[J] = base + (np.array(way[::-1]) + 0.5) * BIN; solved[J] = True
    # The height itself: the middle of the points on that level. Then all tracks together: smooth along each, one height at every switch, and as high as the next track beside.
    mid, w = h0.copy(), np.zeros(n)
    for i in range(n):
        z = Z[i][(Z[i] > h0[i] - 0.6) & (Z[i] < h0[i] + 0.6)]
        if len(z) > 3: mid[i] = np.median(z); w[i] = min(1, len(z) / max(12, 0.4 * len(Z[i])))
    rows = []   # second differences, across the joints of the runs too
    for run in runs:
        J = node[np.concatenate([np.arange(first[i], first[i] + len(S[i]))[::-1 if back else 1] for i, back in run])]; J = J[np.r_[True, J[1:] != J[:-1]]]; d = np.maximum(1, np.hypot(*np.diff(XN[J], axis=0).T) * k)
        rows += [(J[q - 1], J[q], J[q + 1], d[q - 1], d[q]) for q in range(1, len(J) - 1) if J[q - 1] != J[q + 1]]
    R = np.array(rows); a, b, c = R[:, :3].astype(int).T; da, db = R[:, 3:].T; m = len(R); bow = 6.0
    r = np.arange(m); D2 = coo_matrix((np.r_[bow * STEP / da, -bow * STEP * (1 / da + 1 / db), bow * STEP / db], (np.r_[r, r, r], np.r_[a, b, c])), (m, N)).tocsr()
    pairs = np.array([(i, j) for i, j in done.query_pairs(5.2 / k) if node[i] != node[j] and piece[i] != piece[j] and abs(T[i] @ T[j]) > 0.97 and abs(h0[i] - h0[j]) < 1.1 and layer[i] == layer[j]]).reshape(-1, 2)
    e = np.arange(len(pairs)); B = coo_matrix((np.r_[np.ones(len(pairs)), -np.ones(len(pairs))] * np.array(0.5), (np.r_[e, e], node[np.r_[pairs[:, 0], pairs[:, 1]]])), (len(pairs), N)).tocsr()
    h = None; ww = w.copy()
    for turn in range(6):
        A = coo_matrix((ww, (node, node)), (N, N)).tocsr() + D2.T @ D2 + B.T @ B + coo_matrix((np.full(N, 1e-4), (range(N), range(N))), (N, N)); y = np.bincount(node, ww * mid, N) + 1e-4 * h0[ids]
        h = spsolve(A.tocsc(), y); ww = w / (1 + ((mid - h[node]) / 0.3) ** 2)
    # Where a line goes on along the ground or into a tunnel it meets the ground as the app has it, no steeper than 5%.
    G = np.array([q for b, _, _, p in L if b != 'bridge' for q in (p[0], p[-1])]); gt = cKDTree(G)
    E2 = np.unique(node[ends]); pin = E2[gt.query(XN[E2])[0] < 1.5 / k]; g = Ground().at(XN); steps = [(node[f + q], node[f + q + 1]) for f, s in zip(first, S) for q in range(len(s) - 1)]; u, v = np.array(steps).T
    net = coo_matrix((np.maximum(0.01, np.hypot(*(XN[u] - XN[v]).T) * k), (u, v)), (N, N)).tocsr(); raw = h.copy()
    far, _, src = dijkstra(net, directed=False, indices=pin, min_only=True, return_predecessors=True, limit=700); m = np.isfinite(far)
    h[m] = np.minimum(h[m], g[src[m]] + 0.4 + GRADE * far[m]);
    # Where that ground is a little too high the track lies on it; where it is a hill that is really a viaduct above, the track goes under.
    lift = np.maximum(0, g + 0.4 - h); u2 = (lift[u] > 0) & (lift[v] > 0); _, part = connected_components(coo_matrix((np.ones(u2.sum()), (u[u2], v[u2])), (N, N)), directed=False); most = np.zeros(part.max() + 1); np.maximum.at(most, part, lift); h += np.where(most[part] < 3, lift, 0)
    # A track that leaves another one in the middle of a piece begins at that one's height: its end, the two spots there, how far between them.
    # (Not where the laser saw both, and one of them over the other.)
    seg = cKDTree((XN[u] + XN[v]) / 2); joint = []; sure = np.bincount(node, w, N) / np.bincount(node, minlength=N)
    for j in ends:
        here = node[j]
        for q in seg.query_ball_point(X[j], 6 / k):
            a, b = u[q], v[q]; e = XN[b] - XN[a]; l = float(e @ e)
            if here in (a, b) or l == 0 or piece[ids[a]] == piece[j]: continue
            t = float(np.clip((X[j] - XN[a]) @ e / l, 0, 1))
            if np.hypot(*(XN[a] + t * e - X[j])) * k < 1.2 and abs(T[j] @ e) / math.sqrt(l) > 0.8 and (min(sure[here], max(sure[a], sure[b])) < 0.3 or abs(raw[here] - raw[a] * (1 - t) - raw[b] * t) < 1.2): joint.append((here, a, b, t)); break
    # No track climbs more than that: where a neighbor's points, a wire or a hill came between, the least of the heights that breaks the rule gives way
    # (the sum of all changes is the smallest there is, so a few wrong spots yield to the many right ones around them, whole network by whole network).
    # Where a line meets the ground, that is its height.
    J4 = np.array(joint).reshape(-1, 4); ja, jb, jc = J4[:, :3].astype(int).T; jt = J4[:, 3]
    long = np.maximum(0.01, np.hypot(*(XN[u] - XN[v]).T) * k); trust = np.bincount(node, w, N) + 0.05; was = h.copy(); h[pin] = g[pin] + 0.4; trust[pin] = 200
    _, net_of = connected_components(coo_matrix((np.ones(len(u) + len(ja)), (np.r_[u, ja], np.r_[v, jb])), (N, N)), directed=False)
    wrong = np.r_[net_of[u[np.abs(h[u] - h[v]) > STEEP * long + 1e-6]], net_of[ja[np.abs(h[ja] - h[jb] * (1 - jt) - h[jc] * jt) > 0.05]]]
    for c in np.unique(wrong):
        I = np.flatnonzero(net_of == c); new = np.zeros(N, int); new[I] = np.arange(len(I)); m = (net_of[u] == c) & (u != v); a, b, n2, r = new[u[m]], new[v[m]], len(I), np.arange(m.sum()); D = coo_matrix((np.r_[np.ones(len(r)), -np.ones(len(r))], (np.r_[r, r], np.r_[a, b])), (len(r), n2))
        # (h = was + up - down, both at least 0.)
        A = hstack([D, -D]).tocsr(); gap = h[u[m]] - h[v[m]]; lim = STEEP * long[m]; m = net_of[ja] == c; r = np.arange(m.sum()); same_h = {}
        if len(r): Q2 = coo_matrix((np.r_[np.ones(len(r)), jt[m] - 1, -jt[m]], (np.r_[r, r, r], new[np.r_[ja[m], jb[m], jc[m]]])), (len(r), n2)); same_h = dict(A_eq=hstack([Q2, -Q2]).tocsr(), b_eq=-(Q2 @ h[I]))
        f = linprog(np.r_[trust[I], trust[I]], A_ub=vstack([A, -A]), b_ub=np.r_[lim - gap, lim + gap], bounds=(0, None), method='highs-ipm', **same_h); assert f.status == 0, f.message
        h[I] += f.x[:n2] - f.x[n2:]
    print(len(joint), 'tracks leave another in its middle')
    d = np.abs(h - was); print('no steeper than %.1f%%: %d of %d spots moved by more than 0.1 m, %d by more than 1 m, at most %.1f m' % (STEEP * 100, (d > 0.1).sum(), N, (d > 1).sum(), d.max()))
    np.savez(f'{OUT}/rails-heights.npz', X=X, T=T, layer=layer, stone=np.repeat([c == 'rail' for _, c, _ in up], [len(q) for q in S]), h=h[node], raw=raw[node], mid=mid, w=w, ground=ground, piece=piece, node=node)
    print('from the points: median %.2f m, 95%% within %.2f m; at the ground at %d ends' % (*np.percentile(np.abs(mid - raw[node])[w > 0.3], [50, 95]), len(pin)))
    # The table: each run of pieces as one line, only the points it needs (2 m beside, 0.2 m in height).
    out = []
    def thin(P, a, b, keep):
        if b - a < 2: return
        d = P[b] - P[a]; t = np.clip(((P[a + 1:b] - P[a]) @ d) / max(1e-9, d @ d), 0, 1); e = P[a + 1:b] - P[a] - t[:, None] * d; o = np.hypot(np.hypot(e[:, 0], e[:, 1]), e[:, 2]); i = int(o.argmax())
        if o[i] > 1: keep.add(a + 1 + i); thin(P, a, a + 1 + i, keep); thin(P, a + 1 + i, b, keep)
    sys.setrecursionlimit(9999)
    for run in runs:
        J = np.concatenate([np.arange(first[i], first[i] + len(S[i]))[::-1 if back else 1] for i, back in run]); J = J[np.r_[True, node[J][1:] != node[J][:-1]]]
        if len(J) < 2: continue
        # (A change of layer begins a new line.)
        for part in np.split(J, np.flatnonzero(layer[J][1:] != layer[J][:-1]) + 1):
            j0 = np.flatnonzero(J == part[0])[0]; part = np.r_[J[j0 - 1:j0], part] if j0 else part
            if len(part) < 2: continue
            P = np.c_[X[part] * k / 2, h[node[part]] / 0.2]; keep = {0, len(part) - 1}; thin(P, 0, len(part) - 1, keep); K = part[sorted(keep)]
            xy = np.round(X[K] / 2).astype(int); z = np.round(h[node[K]] / UP).astype(int); V = np.c_[xy, z]; V[1:] -= V[:-1].copy(); out.append([int(layer[part[-1]]), *V.ravel().tolist()])
    # Small numbers in one string (as in the city's files: seven bits a byte, signed ones folded): for each line how many points, its layer, then
    # the steps from point to point (two units of a map tile east and south, five centimeters up; the first from the first of the line before).
    import base64
    out.sort(key=lambda l: (l[1] // 1024, l[2])); body, was = bytearray(), [0, 0, 0]
    def put(v):
        while v > 127: body.append(v & 127 | 128); v >>= 7
        body.append(v)
    for l, *v in out:
        put(len(v) // 3); put(l); start = v[:3]; v[:3] = [p - q for p, q in zip(start, was)]; was = start
        for q in v: put(2 * q if q >= 0 else -2 * q - 1)
    f = f'{CLIENT}/src/earth/build/nyc-rails.json'; json.dump(base64.b64encode(bytes(body)).decode(), open(f, 'w')); print(len(out), 'lines,', sum(len(l) // 3 for l in out), 'points,', round(os.path.getsize(f) / 1024, 1), 'KB')

if __name__ == '__main__': globals()[sys.argv[1]]()
