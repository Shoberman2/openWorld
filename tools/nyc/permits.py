"""The building permits of the city (NYC Open Data: DOB NOW job filings, the older BIS jobs, certificates of occupancy; MapPLUTO for the lots).
They say how high a new building was filed to be. Where the list of outlines has a height too, the two agree to the foot for the middle one of
14,657 buildings. And they have finished buildings that the list does not have yet: those get the outline of their tax lot, cut to the floor
area that was filed, along the line that their neighbors keep to the street."""
import csv, json, os, re, time, urllib.parse, urllib.request
from collections import defaultdict
DATA = os.environ.get('NYC_DATA', 'data'); HERE = f'{DATA}/permits'; FT = 0.3048
SETS = {
    'nb': ('w9ak-ipjd', 'job_filing_number,filing_status,house_no,street_name,borough,block,lot,bin,bbl,proposed_height,proposed_no_of_stories,total_construction_floor_area,signoff_date,current_status_date,latitude,longitude', "job_type like '%New Building%'"),
    'bis': ('ic3t-wcy2', 'job__,job_status,house__,street_name,bin__ as bin,bbl,proposed_height,proposed_no_of_stories,total_construction_floor_area,proposed_zoning_sqft,latest_action_date,pre__filing_date,gis_latitude,gis_longitude', "job_type='NB' and doc__='01'"),
    'co': ('pkdm-hqz6', 'job_filing_name,job_type,c_of_o_issuance_date', None),
    'co-bis': ('bs8b-p36w', 'job_number,c_o_issue_date', "job_type='NB'"),
    'alt': ('w9ak-ipjd', 'job_filing_number,job_type,filing_status,house_no,street_name,borough,block,lot,bin,bbl,existing_height,existing_stories,proposed_height,proposed_no_of_stories,total_construction_floor_area,signoff_date,current_status_date,latitude,longitude', "job_type like 'ALT-CO%' or job_type='Alteration CO'"),
    'bis-alt': ('ic3t-wcy2', 'job__,job_status,house__,street_name,bin__ as bin,bbl,existing_height,existingno_of_stories,proposed_height,proposed_no_of_stories,total_construction_floor_area,existing_zoning_sqft,proposed_zoning_sqft,enlargement_sq_footage,latest_action_date,pre__filing_date,gis_latitude,gis_longitude', "job_type='A1' and doc__='01'"),
    'co-bis-a1': ('bs8b-p36w', 'job_number,c_o_issue_date', "job_type='A1'")}
LOTS = 'https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/arcgis/rest/services/MAPPLUTO/FeatureServer/0/query'

def table(name):
    f = f'{HERE}/{name}.csv'; os.makedirs(HERE, exist_ok=True)
    if not os.path.exists(f):
        d, what, where = SETS[name]; q = {'$select': what, '$limit': 900000, '$order': ':id', **({'$where': where} if where else {})}
        open(f, 'wb').write(urllib.request.urlopen(f'https://data.cityofnewyork.us/resource/{d}.csv?' + urllib.parse.urlencode(q), timeout=600).read())
    return csv.DictReader(open(f))

def num(v):
    try: return float(v or 0)
    except ValueError: return 0.0
def day(s):
    m = re.match(r'(\d\d)/(\d\d)/(\d{2,4})', s or ''); return f"{m[3] if len(m[3]) == 4 else '20' + m[3]}-{m[1]}-{m[2]}" if m else (s or '')[:10]

def lot_number(r):
    b = {'manhattan': 1, 'bronx': 2, 'brooklyn': 3, 'queens': 4, 'staten island': 5}.get(r['borough'].strip().lower()); return f"{b}{int(num(r['block'])):05d}{int(num(r['lot'])):04d}" if b and num(r['block']) else ''
def jobs():
    """All permits for new buildings: [{job, bin, bbl, name, h (meters), floors, area (square meters), lat, lon, day, open (since when somebody may live in it)}]."""
    since = {}
    for r in table('co'):
        if 'NEW' in r['job_type'].upper(): j, d = r['job_filing_name'][:9], day(r['c_of_o_issuance_date']); since[j] = min(since.get(j, '9'), d)
    for r in table('co-bis'): j, d = r['job_number'], day(r['c_o_issue_date']); since[j] = min(since.get(j, '9'), d)
    out = {}
    for r in table('nb'):
        if re.search('withdr|disappr', r['filing_status'], re.I): continue
        j = r['job_filing_number'][:9]; d = day(r['current_status_date']); q = out.setdefault(j, {'job': j, 'day': '', 'asked': '2018', 'h': 0, 'floors': 0, 'open': since.get(j, '')})
        if num(r['proposed_height']) and d >= q['day']: q.update(day=d, h=num(r['proposed_height']) * FT, floors=num(r['proposed_no_of_stories']), area=num(r['total_construction_floor_area']) * FT * FT, bin=r['bin'], bbl=r['bbl'] or lot_number(r), name=' '.join(f"{r['house_no']} {r['street_name']}".split()), lat=num(r['latitude']), lon=num(r['longitude']))
    for r in table('bis'):
        if r['job_status'] not in ('P', 'Q', 'R', 'U', 'X') or not num(r['proposed_height']): continue
        j = r['job__']; area = num(r['total_construction_floor_area']) or num(r['proposed_zoning_sqft']) * 1.1
        out[j] = {'job': j, 'day': day(r['latest_action_date']), 'asked': day(r['pre__filing_date']), 'open': since.get(j, ''), 'h': num(r['proposed_height']) * FT, 'floors': num(r['proposed_no_of_stories']), 'area': area * FT * FT, 'bin': r['bin'], 'bbl': r['bbl'], 'name': ' '.join(f"{r['house__']} {r['street_name']}".split()), 'lat': num(r['gis_latitude']), 'lon': num(r['gis_longitude'])}
    # (Two floors of 283 feet, or a tower of one floor, are slips of the pen.)
    # Towers at their full height that nobody lives in yet, with where that was read, and setbacks where a photograph or a plan shows them.
    f = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'standing.json')
    for j, t in (json.load(open(f)) if os.path.exists(f) else {}).items():
        if j in out: out[j].update(open=out[j]['open'] or t['asOf'], tiers=t.get('tiers'), h=t['feet'] * FT if t.get('feet') else out[j]['h'])
    return [q for q in out.values() if q['h'] >= 3 and q['floors'] >= 1 and (2.4 <= q['h'] / q['floors'] <= 6.5 or q['floors'] <= 2 and q['h'] <= 30)]

def enlarged():
    """Old buildings that somebody built floors on top of, or replaced but for a wall: {building number: {h, was (meters, before), floors, more (how many
    floors were added), added (square meters, 0: not known), open, name, bbl}}, for those with a certificate since 2015."""
    since, out = {}, {}
    for r in table('co'):
        if 'NEW BUILDING' != r['job_type'].upper(): j, d = r['job_filing_name'][:9], day(r['c_of_o_issuance_date']); since[j] = min(since.get(j, '9'), d)
    for r in table('co-bis-a1'): j, d = r['job_number'], day(r['c_o_issue_date']); since[j] = min(since.get(j, '9'), d)
    J = {}
    for r in table('alt'):
        j = r['job_filing_number'][:9]; d = day(r['current_status_date'])
        if re.search('withdr|disappr', r['filing_status'], re.I) or not num(r['proposed_height']) or j in J and d < J[j]['day']: continue
        J[j] = {'job': j, 'day': d, 'h': num(r['proposed_height']) * FT, 'was': num(r['existing_height']) * FT, 'floors': num(r['proposed_no_of_stories']), 'more': num(r['proposed_no_of_stories']) - num(r['existing_stories']), 'added': 0, 'bin': r['bin'], 'bbl': r['bbl'] or lot_number(r), 'name': ' '.join(f"{r['house_no']} {r['street_name']}".split())}
    for r in table('bis-alt'):
        if r['job_status'] not in ('P', 'Q', 'R', 'U', 'X') or not num(r['proposed_height']) or day(r['pre__filing_date']) < '2010': continue
        J[r['job__']] = {'job': r['job__'], 'day': day(r['latest_action_date']), 'h': num(r['proposed_height']) * FT, 'was': num(r['existing_height']) * FT, 'floors': num(r['proposed_no_of_stories']), 'more': num(r['proposed_no_of_stories']) - num(r['existingno_of_stories']), 'added': num(r['enlargement_sq_footage']) * FT * FT, 'bin': r['bin'], 'bbl': r['bbl'], 'name': ' '.join(f"{r['house__']} {r['street_name']}".split()),
            'flat': not num(r['enlargement_sq_footage']) and 0 < num(r['proposed_zoning_sqft']) <= 1.02 * num(r['existing_zoning_sqft'])}      # (asked for not a square foot more)
    for j, q in J.items():
        q['open'] = since.get(j, '')
        if q['open'] < '2015' or not q['bin'] or q['bin'][1:] == '000000' or q['was'] < 2.4 or q['h'] < q['was'] + 2.4 or q['more'] < 1 or not 2.4 <= q['h'] / q['floors'] <= 6.5: continue
        if q['bin'] not in out or q['open'] > out[q['bin']]['open']: out[q['bin']] = q
    return out

def lots(bbls):
    """The tax lots of the blocks that these lots are in: {bbl: (ring in degrees or several, lot attributes)}."""
    f = f'{HERE}/lots.json'; C = json.load(open(f)) if os.path.exists(f) else {'blocks': [], 'lots': {}}; have = set(C['blocks'])
    want = sorted({b[:6] for b in bbls if re.fullmatch(r'[1-5]\d{9}', b)} - have); by = defaultdict(list)
    for b in want: by[b[0]].append(b)
    from concurrent.futures import ThreadPoolExecutor
    def ask(part):
        got, at = [], 0
        while True:
            q = {'where': f"BBL >= {part[0]}0000 AND BBL <= {part[-1]}9999 AND BoroCode={part[0][0]} AND Block IN ({','.join(str(int(b[1:])) for b in part)})", 'outFields': 'BBL,LotArea,BldgArea,NumFloors,YearBuilt,BldgClass', 'outSR': 4326, 'geometryPrecision': 7, 'resultOffset': at, 'resultRecordCount': 1000, 'f': 'geojson'}
            for attempt in range(5):
                try: d = json.load(urllib.request.urlopen(LOTS, data=urllib.parse.urlencode(q).encode(), timeout=120)); assert 'features' in d, d; break
                except (OSError, AssertionError, ValueError) as e: print(part[0], str(e)[:120], flush=True); time.sleep(3 * (attempt + 1)); d = {'features': []}
            got += d['features']; at += len(d['features'])
            if len(d['features']) < 1000: return part, got
    parts = [v[i:i + 20] for v in by.values() for i in range(0, len(v), 20)]
    with ThreadPoolExecutor(3) as ex:
        for n, (part, got) in enumerate(ex.map(ask, parts)):
            if not got: continue
            C['blocks'] += part
            for q in got: C['lots'][str(int(q['properties']['BBL']))] = [q['geometry'], q['properties']]
            if n % 20 == 0: print('lots', n, 'of', len(parts), len(C['lots']), flush=True)
    if want: json.dump(C, open(f, 'w'))
    return C['lots']

def by_number(J):
    """The newest permit of each building number."""
    out = {}
    for q in J:
        if q['bin'][1:] != '000000' and (q['bin'] not in out or q['day'] > out[q['bin']]['day']): out[q['bin']] = q
    return out

def not_listed(J, F):
    """Those that somebody lives or works in since 2020 and that are not among the outlines as a new building. (Asked for after 2011: an old
    building gets a new certificate now and then as well. And no garages: the house in front of them has not gone.)"""
    B, L = defaultdict(list), defaultdict(list); out = []; year = lambda f: num(f['construction_year']); high = lambda f: num(f['height_roof']) * FT
    for f in F.values():
        if f['last_status_type'] != 'Demolition':
            B[f['bin']].append(f)
            for b in {f['base_bbl'], f['mappluto_bbl']}: L[b].append(f)
    for q in J:
        if q['open'] < '2020' or q['asked'] < '2012' or q['floors'] < 2 and q['h'] < 6 or any(year(f) >= 2014 for f in B[q['bin']]) or any(year(f) >= 2016 for f in L[q['bbl']]): continue
        if any(0.8 * q['h'] < high(f) < 1.25 * q['h'] and year(f) >= 2000 for f in B[q['bin']] or L[q['bbl']]): continue
        out.append(q)
    return out

def on_lot(q, lot, about, houses, l):
    """Where a building stands on its lot (all in meters): the lot, cut to the floor area that was filed, from the line on that the neighbors keep
    to the street. `about`: the lots around it, `houses`: the outlines around it."""
    import shapely
    # (One floor on what is a strip of road to the tax office: a booth, a deck.)
    if q['floors'] < 2 and not (num(l.get('YearBuilt')) >= 2017 and num(l.get('BldgArea')) > 0): return None
    floors = q['floors']; same = num(l.get('YearBuilt')) >= 2020 and abs(num(l.get('NumFloors')) - floors) <= 1 and num(l.get('BldgArea')) > 0
    plate = num(l['BldgArea']) * FT * FT / max(num(l['NumFloors']), 1) if same else q['area'] / (floors + (1 if floors <= 8 else 1.5)) if q['area'] else 0.6 * lot.area
    if q.get('tiers'): plate = q['tiers'][0][1] * lot.area
    # (The floor area of some small permits is that of a single flat. No house of three floors leaves more than half of a small lot empty.)
    plate = min(max(plate, (0.45 if floors >= 3 and lot.area < 1000 else 0.2) * lot.area, 35), lot.area)
    street = shapely.difference(lot.exterior, shapely.union_all([a.buffer(0.7) for a in about])) if about else lot.exterior
    street = [g for g in getattr(street, 'geoms', [street]) if g.length > 2.5]
    if not street: return lot.buffer(-0.5) if plate > 0.8 * lot.area else None
    street = shapely.MultiLineString(street); block = shapely.union_all([lot] + about).buffer(0.8).buffer(-0.8).boundary; back = 0.0; room = lot
    if floors <= 4:
        d = sorted(shapely.distance(h, block) for h in houses if shapely.distance(h, lot) < 25 and h.area > 35); back = min(d[len(d) // 2], 9.0) if d else 0.0
        # (Where the houses around it stand free, it does too.)
        free = [h for h in houses if shapely.distance(h, lot) < 25 and h.area > 35]; alone = sum(all(shapely.distance(h, o) > 0.8 for o in houses if o is not h) for h in free)
        if free and alone > 0.5 * len(free) and lot.area / max(lot.exterior.length / 4, 1) > 8: room = lot.buffer(-1.3)
    if room.is_empty: return None
    front = street.buffer(back, cap_style='square') if back > 0.3 else None; lo, hi = 2.0, 120.0
    def cut(d): g = shapely.intersection(room, street.buffer(back + d, cap_style='square')); return shapely.difference(g, front) if front is not None else g
    for _ in range(18):
        mid = (lo + hi) / 2
        if cut(mid).area < plate: lo = mid
        else: hi = mid
    g = shapely.simplify(cut(hi).buffer(-0.4, join_style='mitre').buffer(0.4, join_style='mitre'), 0.25); g = max(getattr(g, 'geoms', [g]), key=lambda v: v.area)
    return g if g.geom_type == 'Polygon' and g.area > 25 else None

def upper(outline, lot, about, share):
    """The floors on top, where they take only a part of the house below them (all in meters): along the street, the yard behind them left free."""
    import shapely
    street = shapely.difference(lot.exterior, shapely.union_all([a.buffer(0.7) for a in about])) if lot is not None and about else None
    street = [g for g in getattr(street, 'geoms', [street]) if g.length > 2.5] if street is not None and not street.is_empty else []
    if not street: return steps({'tiers': [[1, share]]}, outline, outline)[0][0]
    line = shapely.MultiLineString(street); lo, hi = 1.0, 150.0; cut = lambda d: shapely.intersection(outline, line.buffer(d, cap_style='square'))
    for _ in range(18):
        mid = (lo + hi) / 2
        if cut(mid).area < share * outline.area: lo = mid
        else: hi = mid
    g = shapely.simplify(cut(hi).buffer(-0.4, join_style='mitre').buffer(0.4, join_style='mitre'), 0.2); return max(getattr(g, 'geoms', [g]), key=lambda v: v.area)

def new_number(q, L, near):
    """The lot of a building whose lot has another number by now (a condominium gets one of its own): the one in the block that is as new and has as
    many floors, else the one its address falls in."""
    import shapely
    if not q['lat']: return ''
    p = shapely.Point(q['lon'], q['lat']); best = ('', 7e-4)
    for b in near:
        g, l = L[b]
        if not g: continue
        d = shapely.distance(shapely.geometry.shape(g), p)
        n = num(l.get('NumFloors'))
        if num(l.get('YearBuilt')) >= 2017 and (abs(n - q['floors']) <= 1 or not n and d < 2e-4) and d < best[1]: best = (b, d)
    return best[0] or next((b for b in near if L[b][0] and shapely.contains(shapely.geometry.shape(L[b][0]), p)), '')

def bulk(q, outline):
    """What the filed floor area says about the shape of a tower whose outline is wider than its floors: a base of a few floors, and how much of the
    outline the ones above it take. (None: the floors fill the outline, or there are few of them.)"""
    n = q['floors']; mean = q['area'] / (n + 1.5) / max(outline, 1); low = 2 if n < 20 else 3; share = (mean * n - low) / max(n - low, 1); top = q['h'] / FT
    if n < 12 or not 0.12 < mean < 0.85: return None
    share = max(share, 0.2); return [[round(1.2 * low / n * top), 1.0], [round(0.88 * top), round(min(share * 1.04, 1), 3)], [round(top), round(share * 0.75, 3)]]

def steps(q, lot, base):
    """The setbacks of a tower: [(outline, from, to)] for its tiers [[up to feet, share of the lot], ...]. Each one stands in the middle of the one below."""
    out, low, g = [], 0.0, base
    for top, share in q['tiers']:
        lo, hi = 0.0, lot.area ** 0.5 / 2
        for _ in range(16):
            mid = (lo + hi) / 2; k = g.buffer(-mid, join_style='mitre')
            if k.area > share * lot.area: lo = mid
            else: hi = mid
        k = g.buffer(-lo, join_style='mitre'); g = max(getattr(k, 'geoms', [k]), key=lambda v: v.area); out.append((g, low, top * FT)); low = top * FT
    return out

if __name__ == '__main__':
    J = jobs(); print(len(J), 'permits', sum(bool(q['open']) for q in J), 'opened')
