"""Step 2: what each building is made of: the facade kind, its colors, floors, street level and roof, from the city's records.

Sources, best first: known.txt (well-known towers), the Landmarks Commission's database of historic buildings (material, style, year),
colors mapped in OpenStreetMap, the facade inspections every building over six floors must file (wall types), and for the rest the tax lot's
building class, year and floors (PLUTO) with the building's year and height (building footprints).
"""
import csv, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
hexs = lambda s: [int(x, 16) for x in s.split()]
RED = hexs('8e4a39 7f4033 9b5541 86503f 74392d a5604a 91523f')
BROWN = hexs('6b4738 7a5342 5f4034 73503f')
TAN = hexs('c2a57c b99a72 cbb28c b08f68 d0ba97 bfa382')
ORANGE = hexs('a9623f b56c47 9e5a3b')
WHITE = hexs('dedad0 d6d2c7 e3dfd6 d9d4c6')
GREY = hexs('a8a49b 969289 b3afa5 8d8a83')
STONE = hexs('d2c8b4 cbbfa8 d9d0be c4b89f cfc6b3')
BROWNSTONE = hexs('6f4a3a 7a5140 634136 80584a 5d3d31 8a6150 7b4a3a')
PAINT = hexs('d8d2c3 b8c0b8 c9b59a e6e1d6 9aa29a a4614c cfc6ae 7f8780')
SIDING = hexs('e9e6dd d9dcd8 cfd6d8 e3dac2 c3ccc2 b9c3cb f0eee7 d4c7ad cdbfa6 e4e1da')
CONCRETE = hexs('b7b0a3 a9a296 c3bcae 9d978c')
GLASS = {1950: hexs('6d8583 54625f 3c3a34 7a8a90'), 1968: hexs('2c2e30 3a342c 4a4137 26292b 57615f'), 1980: hexs('4f6870 5e7b86 3f565c 7f8f94 6d7f8a'),
         1995: hexs('7f98a8 6f8a9c 8ea4b0 7b929b'), 2005: hexs('8fa5b6 9db2c0 86a0b4 a3b5c1 7e97ab')}

# kind: usual floor height, street-level height, bay width (meters); the window layout itself is in facades.ts
KIND = {
    'brownstone': (3.35, 0, 1.95), 'federal': (3.05, 0, 2.05), 'townhouse': (3.45, 0, 2.05), 'rowbrick': (2.95, 0, 2.2), 'frame': (2.85, 0, 2.3),
    'tenement': (3.05, 4.0, 1.9), 'prewar': (3.05, 4.4, 2.1), 'limestone': (3.6, 5.6, 1.9), 'deco': (3.55, 5.6, 1.85), 'beaux': (3.9, 5.8, 2.4), 'castiron': (4.3, 5.0, 2.6),
    'loft': (3.8, 4.8, 2.9), 'office': (3.65, 5.4, 1.9), 'postwar': (2.8, 4.0, 3.0), 'project': (2.65, 0, 2.6), 'condobrick': (2.95, 4.6, 2.7),
    'pier': (3.85, 6.0, 1.5), 'grid': (3.8, 5.6, 1.9), 'arch': (3.4, 5.4, 2.4), 'civic': (4.0, 0, 2.7), 'church': (9.0, 0, 4.2), 'store': (4.2, 4.2, 3.0),
    'industrial': (4.2, 0, 3.6), 'blank': (4.0, 0, 6.0), 'plain': (4.0, 0, 6.0), 'glass': (3.9, 5.2, 1.5),
}
GROUND = dict(none=0, shops=1, lobby=2)
SYSTEM = dict(grid=0, ribbon=1, fins=2)

def known():
    by, addr = {}, {}
    for line in open(os.path.join(HERE, 'known.txt')):
        line = line.split('#')[0].rstrip()
        if not line: continue
        if line.startswith('a:'):
            w = line[2:].split(); i = next(k for k, x in enumerate(w) if x in KIND); addr[' '.join(w[:i])] = w[i:]
        else:
            w = line.split(); by[int(w[0])] = w[1:]
    def rec(w):
        return dict(kind=w[0], wall=int(w[-1], 16), system=next((SYSTEM[x] for x in w if x in SYSTEM), 0), light='light' in w)
    return {k: rec(v) for k, v in by.items()}, {k: rec(v) for k, v in addr.items()}

NAMED = {'black': 0x26272a, 'white': 0xe4e0d7, 'beige': 0xcdbb9a, 'red': 0x8e4a39, 'grey': 0x9a978f, 'gray': 0x9a978f, 'brown': 0x6b4738, 'silver': 0xb4babe, 'blue': 0x6f8fa8,
         'tan': 0xc2a57c, 'yellow': 0xcdb27c, 'orange': 0xa9623f, 'green': 0x6d8b7a, 'gold': 0xb39658, 'cream': 0xddd3bb, 'pink': 0xc4988a, 'maroon': 0x6a3229, 'darkgray': 0x5a5a5a, 'lightgray': 0xc4c2bc, 'lightgrey': 0xc4c2bc}
def css(c):
    c = (c or '').strip().lower()
    if re.fullmatch(r'#[0-9a-f]{6}', c): return int(c[1:], 16)
    if re.fullmatch(r'#[0-9a-f]{3}', c): return int(''.join(x * 2 for x in c[1:]), 16)
    return NAMED.get(c)

def rnd(n, k):
    """A steady number 0..1 for building n."""
    x = (n * 2654435761 + k * 40503) & 0xffffffff
    x ^= x >> 15; x = (x * 2246822519) & 0xffffffff; x ^= x >> 13
    return x / 2 ** 32
pick = lambda l, n, k=1: l[int(rnd(n, k) * len(l)) % len(l)]

def stone_color(mat, n):
    m = mat.lower()
    if 'brownstone' in m or 'nova scotia' in m: return pick(BROWNSTONE, n)
    if 'red sandstone' in m: return 0x8a4f3e
    if 'white' in m: return pick(WHITE, n)
    if any(w in m for w in ('buff', 'tan', 'yellow', 'beige', 'blonde', 'ochre', 'amber', 'light')) and 'brick' in m: return pick(TAN, n)
    if ('gray' in m or 'grey' in m) and 'brick' in m: return pick(GREY, n)
    if 'orange' in m: return pick(ORANGE, n)
    if 'brown' in m or 'dark' in m: return pick(BROWN, n)
    if 'roman' in m or 'iron-spot' in m: return pick(TAN + BROWN, n)
    if 'brick' in m: return pick(RED, n)
    if any(w in m for w in ('limestone', 'marble', 'stone', 'cast stone', 'terra cotta', 'sandstone', 'ashlar')): return pick(STONE, n)
    if 'granite' in m: return pick(GREY + STONE, n)
    if 'cast iron' in m or m == 'iron': return pick(PAINT, n)
    if any(w in m for w in ('wood', 'clapboard', 'siding', 'shingle')): return pick(SIDING, n)
    if 'stucco' in m: return pick(PAINT + STONE, n)
    if 'concrete' in m or 'cement' in m: return pick(CONCRETE, n)
    if 'schist' in m: return 0x7d786f
    return None

def dress(b, f, p, l, w, osm, mine, manhattan, elevation):
    """b: bin, height of the main roof (m), width (m), area (m2), alone (stands free) | f: footprint record, p: tax lot, l: Landmarks Commission, w: wall types, osm: (color, material)."""
    n = b['bin'] or b['doitt']; h = b['h']
    cls = (p or {}).get('bldgclass', '') or ''
    num = lambda r, k: float((r or {}).get(k) or 0)
    # (A tower of thirty meters is no row house: the Landmarks Commission has what stood there before, or the house at its foot.)
    if l and h >= 30 and any(s in ((l or {}).get('build_type') or '').lower() for s in ('row house', 'town house', 'dwelling', 'stable', 'carriage')): l = None
    year = 0
    if l and l['date_low'] not in ('', '0'): year = int(float(l['date_low']))
    if not 1650 < year < 2027: year = int(num(f, 'construction_year'))
    if not 1650 < year < 2027: year = int(num(p, 'yearbuilt'))
    if not 1650 < year < 2027: year = 1925
    code = (f or {}).get('feature_code', '')
    types, mats, other = w or (set(), set(), '')
    mat = (l or {}).get('mat_prim', '') or ''
    if mat in ('0', 'Not determined', 'Undetermined', 'None'): mat = ''
    style = ((l or {}).get('style_prim') or '').lower(); use = ((l or {}).get('build_type') or '').lower()
    A = cls[:1]; shops = num(p, 'retailarea') > 0 or cls in ('C7', 'S1', 'S2', 'S3', 'S4', 'S5', 'S9', 'D6', 'D7', 'K1', 'K2', 'K4', 'K5', 'K9', 'RK')
    osm_c, osm_m = osm or (None, '')
    glassy = ('GLASS' in types or 'METAL & GLASS' in types or 'GLASS' in mats and not ({'MASONRY', 'NATURAL STONE'} & mats) or osm_m == 'glass')
    kind, sys, light = None, 0, False
    if mine: kind, wall, sys, light = mine['kind'], mine['wall'], mine['system'], mine['light']
    else:
        wall = None
        # What it is.
        if code == '5110' or (A == 'G' and h < 7) or 'garage' in use and h < 7: kind = 'blank'
        elif A == 'M' or 'church' in use: kind = 'church' if h > 8 else 'civic'
        elif mat == 'Cast Iron': kind = 'castiron'
        elif 'row house' in use or 'town house' in use or 'converted dwelling' in use or (cls in ('A4', 'C5', 'A7') and h < 24):
            kind = ('brownstone' if 'brownstone' in mat.lower() or not mat and 1855 < year < 1900 else
                    'townhouse' if any(s in style for s in ('beaux', 'georgian', 'neo-ren', 'renaissance', 'federal')) and year > 1885 or 'limestone' in mat.lower() else
                    'frame' if 'wood' in mat.lower() else 'federal' if year < 1860 or 'greek' in style else 'brownstone' if year < 1912 else 'rowbrick')
        elif 'wood' in mat.lower() or 'clapboard' in mat.lower() or 'siding' in mat.lower(): kind = 'frame'
        elif A in 'AB' and A:
            if cls == 'B2' or cls in ('A0', 'A1', 'A2', 'A3', 'A6', 'B3', 'B9', 'A9') and b['alone'] and year < 1950: kind = 'frame'
            elif not b['alone'] and year < 1912: kind = 'brownstone' if rnd(n, 9) < 0.45 else 'federal'
            else: kind = 'rowbrick'
        elif A == 'J' or cls in ('U4', 'E7', 'U0', 'U2', 'U6'): kind = 'blank'
        elif A in ('E', 'F', 'U', 'T', 'G') and A: kind = 'loft' if h > 14 and year < 1946 else 'industrial'
        elif A == 'K' and h < 14 or cls == 'S0': kind = 'store'
        elif A in ('W', 'I', 'N', 'Y', 'P') and A: kind = 'civic' if year < 1948 else 'grid' if year < 1985 else 'condobrick'
        elif A == 'L': kind = 'castiron' if year < 1893 and manhattan == 'soho' and rnd(n, 4) < 0.7 else 'loft'
        elif A == 'O' or cls in ('RB', 'RC', 'RI') and h > 30 or A == 'K':
            kind = 'office' if year < 1928 else 'deco' if year < 1946 else 'office' if year < 1957 else 'pier' if year < 1978 and rnd(n, 5) < 0.45 else 'grid' if rnd(n, 6) < 0.35 else 'glass'
            if h < 25 and year >= 1946: kind = 'store' if h < 9 else 'postwar'
            if h < 25 and year < 1928: kind = 'loft'
        elif A in ('C', 'S') and A:
            kind = 'tenement' if year < 1932 and h > 9.5 else 'rowbrick' if h < 13 else 'prewar' if year < 1946 else 'postwar' if year < 1990 else 'condobrick'
            if cls in ('C0', 'C3', 'S1', 'S2', 'S3') and h < 11.5 and b['alone'] and year < 1930 and not manhattan: kind = 'frame'
        else:       # elevator apartments, condominiums, hotels and the rest
            kind = 'tenement' if h < 21 and year < 1916 else 'prewar' if year < 1946 else 'project' if (p or {}).get('nycha') and year < 1980 else 'postwar' if year < 1984 else 'condobrick'
            if A == 'H' and year < 1946 and h > 40: kind = 'beaux' if rnd(n, 7) < 0.4 else 'prewar'
            if 1939 < year < 1980 and num(p, 'numbldgs') >= 4 and h > 14 and A == 'D': kind = 'project'
            if year >= 2004 and h > 45 and rnd(n, 8) < 0.6: kind = 'glass'
            if h < 9: kind = 'store' if shops else 'rowbrick'
        if (p or {}).get('nycha') and h > 9: kind = 'project'
        # What the inspectors saw on it.
        if year >= 1950 and glassy and h > 25 and kind not in ('project', 'church', 'civic'): kind = 'glass'
        elif kind == 'glass' and types and not glassy and 'CURTAIN WALL' not in types: kind = 'condobrick' if A in ('D', 'R', 'H') else 'grid'
        if 'CAST IRON' in types and year < 1900: kind = 'castiron'
        if year < 1946 and ('STONE LIMESTONE' in types or 'LIMESTONE' in mat.upper() and 'brick' not in ((l or {}).get('mat_sec') or '').lower()) and h > 24 and kind in ('office', 'prewar', 'deco'): kind = 'limestone'
        # Its color.
        if osm_c is not None: wall = osm_c
        elif mat: wall = stone_color(mat, n)
        if wall is None and types | mats:
            t = types | mats
            if 'BROWNSTONE' in t: wall = pick(BROWNSTONE, n)
            elif kind in ('limestone', 'beaux'): wall = pick(STONE, n)
            elif 'CONCRETE' in t and not {'BRICK MASONRY', 'MASONRY'} & t: wall = pick(CONCRETE, n)
            elif 'STUCCO' in t and 'BRICK MASONRY' not in t: wall = pick(STONE + PAINT, n)
        if kind == 'glass':
            era = max(y for y in GLASS if y <= max(year, 1950)); wall = pick(GLASS[era], n); r = rnd(n, 10); sys = 0 if r < 0.6 else 1 if r < 0.8 else 2; light = year > 1984 and rnd(n, 11) < 0.35
        if wall is None:
            wall = pick({'brownstone': BROWNSTONE, 'federal': RED, 'townhouse': RED + STONE, 'rowbrick': RED + BROWN + TAN, 'frame': SIDING, 'tenement': RED + RED + BROWN + TAN + PAINT, 'castiron': PAINT,
                         'prewar': RED + BROWN + TAN + TAN, 'limestone': STONE, 'beaux': STONE, 'deco': TAN, 'loft': RED + TAN + BROWN + GREY, 'office': TAN + STONE + GREY,
                         'postwar': (RED + ORANGE + BROWN if not manhattan else WHITE + WHITE + RED + TAN), 'project': RED + BROWN + ORANGE, 'condobrick': RED + TAN + GREY + ORANGE, 'pier': STONE + GREY, 'grid': CONCRETE + STONE,
                         'civic': RED + TAN + STONE, 'church': STONE + GREY + RED, 'store': TAN + RED + PAINT, 'industrial': RED + CONCRETE + PAINT, 'blank': CONCRETE + RED + PAINT, 'arch': GREY}.get(kind, TAN), n)
    # Floors: as many as the tax lot says, if that leaves a floor a plausible height.
    std, gh, bay = KIND[kind]
    house = kind in ('brownstone', 'federal', 'townhouse', 'rowbrick', 'frame')
    if gh and h < 7: gh = 0
    if kind == 'store': gh = min(4.4, max(3.2, h - 0.8)) if h < 9 else 4.2
    if house and shops and h >= 7: gh = 3.8
    first = gh if gh else {'brownstone': 1.7, 'federal': 1.0, 'townhouse': 0.6, 'frame': 0.7, 'rowbrick': 0.5}.get(kind, 0.6)
    floors = num(p, 'numfloors') if b['main'] else 0
    ok = False
    if floors >= 1.5:
        full = floors - (1 if gh else 0)
        fh = (h - first) / max(1, full)
        ok = (2.5 if kind not in ('glass', 'office', 'pier', 'grid') else 2.7) <= fh <= (5.2 if h < 60 else 4.9)
    if not ok:
        full = max(1, round((h - first) / std)); fh = (h - first) / full
    fh = min(6.3, max(2.3, fh))
    if kind == 'church': fh = min(6.3, max(5, h * 0.6))
    ground = GROUND['shops'] if (shops or kind == 'store') and gh else GROUND['lobby'] if gh and kind not in ('tenement', 'loft') else GROUND['shops'] if gh else 0
    return dict(kind=kind, wall=wall, system=sys, light=bool(light), floor=fh, streeth=gh, ground=elevation, bay=bay * (0.94 + 0.12 * rnd(n, 12)) if not mine else bay, street=ground, year=year,
                floors=int(min(255, round(full + (1 if gh else 0)))), pitched=bool(kind == 'frame' and h < 13 and rnd(n, 13) < 0.92))
