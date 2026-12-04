#!/usr/bin/env python3
"""Cut the first playable slice of real South Boston out of data/southie.json and bake it into game units.

Slice: Broadway from Dorchester St to L St, City Point and Castle Island (Reserved Channel to Carson Beach).
Output: data/southie-slice.json, everything already in game units (+x east, +y south, origin at the slice's NW corner).

Game scale: 6 units per metre horizontally (robots and cars are oversized, like every GTA-style map), heights x14.
The map is rotated ~2 degrees so Southie's street grid lines up with the axes; that lets the engine use axis-aligned
boxes for building collision while the renderer extrudes the real footprints.

Run:  tools/.venv/bin/python tools/build_slice.py
Data (c) OpenStreetMap contributors, ODbL.
"""
import json, math, os, random
from shapely.geometry import Polygon, MultiPolygon, LineString, Point, box
from shapely.ops import unary_union
from shapely import affinity

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'data', 'southie.json')
OUT = os.path.join(HERE, '..', 'data', 'southie-slice.json')

S = 6.0            # game units per metre
HS = 14.0          # game height units per metre
CROP = (1450, 1050, 4526, 2450)   # slice in source metres (x0, y0, x1, y1) after rotation
MARGIN = 500       # metres of extra water/land drawn around the slice (not playable)
SIDEWALK = 16      # game units
ROAD_MIN = {'main': 120, 'hwy': 120, 'street': 88, 'service': 56}

src = json.load(open(SRC))
R = random.Random(7)

# ---- grid angle: length-weighted mean of street directions near 90 degrees
N = [(x / 10, y / 10) for x, y in src['roads']['nodes']]
def epts(e): return [N[e['a']]] + [(x / 10, y / 10) for x, y in e['p']] + [N[e['b']]]
acc = 0.0; wsum = 0.0
for e in src['roads']['edges']:
    if e['c'] not in ('street', 'main'): continue
    p = epts(e)
    for (x0, y0), (x1, y1) in zip(p, p[1:]):
        L = math.hypot(x1 - x0, y1 - y0); a = math.degrees(math.atan2(y1 - y0, x1 - x0)) % 90
        if 84 < a < 90: acc += a * L; wsum += L
ROT = 90 - acc / wsum          # degrees to rotate (counter-clockwise in screen coords) so the grid is axis-aligned
PIV = ((CROP[0] + CROP[2]) / 2, (CROP[1] + CROP[3]) / 2)
print(f'grid angle correction: {ROT:.2f} deg')

def tx(g):
    """source metres geometry -> rotated, cropped game units"""
    g = affinity.rotate(g, ROT, origin=PIV)
    g = affinity.translate(g, -CROP[0], -CROP[1])
    return affinity.scale(g, S, S, origin=(0, 0))
def txp(x, y):
    a = math.radians(ROT); dx, dy = x - PIV[0], y - PIV[1]
    rx, ry = PIV[0] + dx * math.cos(a) - dy * math.sin(a), PIV[1] + dx * math.sin(a) + dy * math.cos(a)
    return (rx - CROP[0]) * S, (ry - CROP[1]) * S

W = round((CROP[2] - CROP[0]) * S); H = round((CROP[3] - CROP[1]) * S)
PLAY = box(0, 0, W, H)
VIEW = box(-MARGIN * S, -MARGIN * S, W + MARGIN * S, H + MARGIN * S)
poly = lambda pts: Polygon([(x / 10, y / 10) for x, y in pts]).buffer(0)

def rings(g, simp=1.5):
    """polygon(s) -> list of [outer, holes...] flat int rings"""
    out = []
    if g.is_empty: return out
    for p in (g.geoms if hasattr(g, 'geoms') else [g]):
        if p.geom_type != 'Polygon' or p.area < 40: continue
        p = p.simplify(simp, preserve_topology=True)
        if p.is_empty: continue
        rs = [p.exterior] + list(p.interiors)
        out.append([[v for xy in list(r.coords)[:-1] for v in (round(xy[0]), round(xy[1]))] for r in rs])
    return out

# ---- roads: graph (traffic) + surfaces
nodes, nid = [], {}
def node(x, y):
    k = (round(x), round(y))
    if k not in nid: nid[k] = len(nodes); nodes.append([k[0], k[1]])
    return nid[k]
edges, road_buf, walk_buf, lines = [], [], [], []
names, name_id = [''], {'': 0}
def nm(n):
    n = n or ''
    if n not in name_id: name_id[n] = len(names); names.append(n)
    return name_id[n]
for e in src['roads']['edges']:
    cls = 'main' if e['c'] in ('main', 'hwy') else e['c']
    if cls not in ROAD_MIN: continue
    ls = tx(LineString(epts(e))).simplify(3)
    clip = ls.intersection(VIEW)
    if clip.is_empty: continue
    width = max(e['w'] * S, ROAD_MIN[cls]) if cls != 'service' else ROAD_MIN['service']
    road_buf.append(clip.buffer(width / 2, quad_segs=4))
    walk_buf.append(clip.buffer(width / 2 + SIDEWALK, quad_segs=4))
    play = ls.intersection(PLAY)
    if cls == 'service' or play.is_empty: continue
    for seg in (play.geoms if hasattr(play, 'geoms') else [play]):
        if seg.geom_type != 'LineString' or seg.length < 20: continue
        c = list(seg.coords)
        ids = [node(*c[0])] + [node(*p) for p in c[1:]]
        for a, b in zip(ids, ids[1:]):
            if a != b: edges.append([a, b, round(width / 2), 0 if cls == 'main' else 1, nm(e.get('n'))])
        if cls == 'main': lines.append([v for xy in c for v in (round(xy[0]), round(xy[1]))])
roads = unary_union(road_buf)
walks = unary_union(walk_buf).difference(roads)
road_keepout = unary_union(walk_buf)

# ---- water, land, parks, beaches, piers, parking
water = unary_union([tx(poly(w['p'])) for w in src['water']]).intersection(VIEW)
piers = unary_union([tx(poly(p['p'])) for p in src['piers']]).intersection(VIEW)
SRCBOX = tx(box(0, 0, src['meta']['w'] / 10, src['meta']['h'] / 10))   # beyond the fetched data it's harbour
land = VIEW.intersection(SRCBOX).difference(water)
parks = [(tx(poly(p['p'])).intersection(VIEW), p.get('k', 'park')) for p in src['parks']]
beaches = unary_union([tx(poly(b['p'])) for b in src['beaches']]).intersection(VIEW)
parking = unary_union([tx(poly(p['p'])) for p in src['parking']]).intersection(VIEW).difference(roads)

# water collision: rasterise (water minus piers) inside the playable box into merged rects
def rect_cover(g, cell):
    """polygon -> axis-aligned rects covering it (cell-centre rasterisation, runs merged vertically)"""
    if g.is_empty: return []
    x0, y0, x1, y1 = g.bounds
    from shapely import prepared
    pg = prepared.prep(g)
    rows = {}
    j = 0; y = y0
    while y < y1:
        runs = []; i0 = None; x = x0
        while x < x1 + cell:
            inside = x < x1 and pg.contains(Point(x + cell / 2, y + cell / 2))
            if inside and i0 is None: i0 = x
            if not inside and i0 is not None: runs.append((round(i0), round(x))); i0 = None
            x += cell
        rows[j] = (y, runs); j += 1; y += cell
    out, open_ = [], {}
    for j in sorted(rows):
        y, runs = rows[j]; nxt = {}
        for r in runs:
            if r in open_: nxt[r] = open_[r]
            else: nxt[r] = y
        for r, ys in open_.items():
            if r not in nxt: out.append([r[0], round(ys), r[1] - r[0], round(y - ys)])
        open_ = nxt
    yend = y0 + len(rows) * cell
    for r, ys in open_.items(): out.append([r[0], round(ys), r[1] - r[0], round(yend - ys)])
    return out
water_play = water.intersection(PLAY).difference(piers.buffer(4))
water_rects = rect_cover(water_play, 30)

# ---- buildings: real footprints (render) + box cover (collision)
blds = []
for b in src['buildings']:
    g = tx(poly(b['p']))
    if not g.intersects(PLAY): continue
    g = g.intersection(PLAY).difference(road_keepout)
    if g.is_empty: continue
    parts = [p for p in (g.geoms if hasattr(g, 'geoms') else [g]) if p.geom_type == 'Polygon' and p.area > 900]
    for p in parts:
        p = p.simplify(2, preserve_topology=True)
        bx0, by0, bx1, by1 = p.bounds
        if p.area / max(1, (bx1 - bx0) * (by1 - by0)) > 0.88: cover = [[round(bx0 + 1), round(by0 + 1), round(bx1 - bx0 - 2), round(by1 - by0 - 2)]]
        else: cover = rect_cover(p, 10)
        if not cover: continue
        h = round(max(8.0, b.get('h') or 9.0) * HS)
        blds.append({'p': rings(p, 0)[0][0], 'h': h, 's': b.get('s', 'brick'), 'r': cover})

# ---- trees, props, parked-car spots, labels
inplay = lambda x, y: 0 <= x <= W and 0 <= y <= H
trees = [[round(x), round(y)] for x, y in (txp(t[0] / 10, t[1] / 10) for t in src['trees']) if inplay(x, y) and not road_keepout.contains(Point(x, y))]
props = []
for p in src['props']:
    x, y = txp(p['x'] / 10, p['y'] / 10)
    if inplay(x, y): props.append([p['t'], round(x), round(y)])
spots = []
for a, b, hw, cls, _n in edges:
    if cls != 1: continue
    (ax, ay), (bx, by) = nodes[a], nodes[b]; L = math.hypot(bx - ax, by - ay)
    if L < 160: continue
    ang = math.atan2(by - ay, bx - ax); nx, ny = -math.sin(ang), math.cos(ang)
    t = 70
    while t < L - 70:
        side = R.choice((-1, 1)); off = hw - 16
        spots.append([round(ax + (bx - ax) * t / L + nx * off * side), round(ay + (by - ay) * t / L + ny * off * side), round(ang + (0 if side > 0 else math.pi), 3)])
        t += 75 + R.random() * 60
R.shuffle(spots); spots = spots[:260]
labels = []
for p in src['pois']:
    x, y = txp(p['x'] / 10, p['y'] / 10)
    if inplay(x, y) and p.get('n'): labels.append({'x': round(x), 'y': round(y), 'n': p['n'], 'k': p.get('k', '')})
streets = []
for s in src['streets']:
    x, y = txp(s['x'] / 10, s['y'] / 10)
    if inplay(x, y): streets.append({'x': round(x), 'y': round(y), 'n': s['n'], 'a': round(s.get('a', 0) + math.radians(ROT), 3)})

# ---- real places (OSM shops, bars, food) with parody signs, corner spas, memorials
SRC_LAT0 = (42.325 + 42.350) / 2
SMX, SMY = 111320.0 * math.cos(math.radians(SRC_LAT0)), 110574.0
def ll(lat, lon): return txp((lon + 71.065) * SMX, (42.350 - lat) * SMY)
PARODY = {'7-Eleven': '6-Twelve', 'The Island Store': 'Island Packie', 'Stop & Shop': 'Stop & Clank', 'Walgreens': 'Wallgears',
          'Starbucks': 'Starbolts', 'CVS Pharmacy': 'CVBolt Pharmacy', 'Taco Bell': 'Taco Bolt', 'Bank of America': 'Bank of Robomerica',
          'Eastern Bank': 'Eastern Bolt Bank', 'Caffè Nero': 'Caffè Servo', 'JP Licks': 'JP Lugnuts', "Sullivan's": "Sully's Snack Shack",
          "Murphy's Law": "Murphy's Lube", 'Shamrock Pub': 'Shamrock Oil Pub', 'Stats Bar & Grille': 'Stats Bar & Grease',
          'My Diner': 'My Diode Diner', 'Local 149': 'Local 1-4-Bolt', 'The Galley Diner': 'The Gearley Diner', 'Village Pizza & Grill': 'Village Pizza & Grille Plate',
          "Annie's Bakery and Cafe": "Anode's Bakery", 'Lincoln Tavern & Restaurant': 'Lincoln Tavern & Recharge', 'Loco Taqueria & Oyster Bar': 'Loco Torque-ria',
          'Capo': 'Capo-citor', 'Fat Baby': 'Fat Battery', 'Roza Lyons': 'Rotor Lyons', 'Petula’s': 'Petabyte’s', 'Publico': 'Publi-coil',
          'PS Gourmet': 'PSU Gourmet', 'G Town': 'G-Torque', 'Otto Pizza': 'Auto Pizza', "Sal's On The Lagoon": "Servo Sal's on the Lagoon",
          'Sidewalk Cafe': 'Sidewalk Circuit Cafe'}
KIND = {'convenience': 'packie', 'alcohol': 'packie', 'supermarket': 'packie', 'deli': 'packie', 'bar': 'bar', 'pub': 'bar',
        'restaurant': 'food', 'fast_food': 'food', 'cafe': 'cafe', 'ice_cream': 'cafe', 'pharmacy': 'pharmacy', 'chemist': 'pharmacy', 'bank': 'bank'}
def door_for(x, y):
    """nearest sidewalk point between the place and its street, facing the street"""
    best = None
    for a, b, hw, cls, n in edges:
        (ax, ay), (bx, by) = nodes[a], nodes[b]; L2 = (bx - ax) ** 2 + (by - ay) ** 2
        if L2 < 1: continue
        t = max(0, min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L2)); px, py = ax + (bx - ax) * t, ay + (by - ay) * t
        d = math.hypot(x - px, y - py)
        if best is None or d < best[0]: best = (d, px, py, hw, n)
    d, px, py, hw, n = best
    ux, uy = ((x - px) / d, (y - py) / d) if d > 1 else (0, 1)
    off = hw + SIDEWALK - 4
    return round(px + ux * off), round(py + uy * off), round(math.atan2(-uy, -ux), 3), names[n]
places, memorials = [], []
POIF = os.path.join(HERE, '..', 'data', 'raw', 'osm-pois.json')
if os.path.exists(POIF):
    for el in json.load(open(POIF))['elements']:
        t = el.get('tags', {}); c = el.get('center') or ({'lat': el['lat'], 'lon': el['lon']} if 'lat' in el else None)
        if not c: continue
        x, y = ll(c['lat'], c['lon'])
        if not inplay(x, y): continue
        hist = t.get('historic') or t.get('memorial')
        if hist in ('memorial', 'monument', 'fort', 'statue', 'war_memorial'):
            n = t.get('name') or ''
            k = 'fort' if hist == 'fort' else 'dorchester' if 'Dorchester Heights' in n else 'farragut' if 'Farragut' in n else 'vietnam' if 'Vietnam' in n else 'stone'
            memorials.append({'k': k, 'n': n, 'x': round(x), 'y': round(y)}); continue
        kind = KIND.get(t.get('shop') or t.get('amenity'))
        name = t.get('name')
        if not kind or not name: continue
        dx, dy, a, street = door_for(x, y)
        places.append({'n': PARODY.get(name, name), 'k': kind, 'x': dx, 'y': dy, 'a': a, 'st': street})
# corner spas: generic corner stores on Broadway-area corners (Boston calls them "spas")
SPA_NAMES = ['Broadway Spa', 'Corner Packie', 'Southie Variety', 'City Point Spa', 'Day Boulevard Spa', 'Two Bolts Market', 'Green Line Spa', 'Telegraph Variety']
taken = [(p['x'], p['y']) for p in places if p['k'] == 'packie']
deg = {}
for a, b, hw, cls, n in edges: deg.setdefault(a, set()).add((cls, n)); deg.setdefault(b, set()).add((cls, n))
corners = [i for i, s_ in deg.items() if any(c == 0 for c, _ in s_) and len({n for _, n in s_}) >= 2]
R.shuffle(corners); k = 0
for i in corners:
    if k >= len(SPA_NAMES): break
    x, y = nodes[i]
    if any(math.hypot(x - tx_, y - ty_) < 1500 for tx_, ty_ in taken): continue
    sx, sy = R.choice((-1, 1)), R.choice((-1, 1))
    dx, dy, a, street = door_for(x + sx * 150, y + sy * 150)
    places.append({'n': SPA_NAMES[k], 'k': 'packie', 'x': dx, 'y': dy, 'a': a, 'st': street}); taken.append((x, y)); k += 1
# L Street Tavern: 658 East 8th Street, on the corner of L Street (not in OSM). The game puts Derek Lane inside.
tavern = None
e8 = [i for i, (a, b, hw, c, n) in enumerate(edges) if names[n] == 'East Eighth Street']
ls_ = [i for i, (a, b, hw, c, n) in enumerate(edges) if names[n] == 'L Street']
corner = None
for i in e8:
    for j in ls_:
        sh = {edges[i][0], edges[i][1]} & {edges[j][0], edges[j][1]}
        if sh: corner = nodes[sh.pop()]
if corner:
    cx_, cy_ = corner
    cand = []
    for bi, b in enumerate(blds):
        P_ = Polygon([(b['p'][k], b['p'][k + 1]) for k in range(0, len(b['p']), 2)])
        c = P_.centroid
        if c.x > cx_ and c.y < cy_ and P_.distance(Point(cx_, cy_)) < 160: cand.append((P_.distance(Point(cx_, cy_)), bi, c))   # NE corner lot
    if cand:
        _, bi, c = min(cand)
        best = None
        for a, b, hw, cls, n in edges:   # door on East 8th, in front of the building
            if names[n] != 'East Eighth Street': continue
            (ax, ay), (bx2, by2) = nodes[a], nodes[b]; L2 = (bx2 - ax) ** 2 + (by2 - ay) ** 2
            t = max(0, min(1, ((c.x - ax) * (bx2 - ax) + (c.y - ay) * (by2 - ay)) / L2)); px, py = ax + (bx2 - ax) * t, ay + (by2 - ay) * t
            d = math.hypot(c.x - px, c.y - py)
            if best is None or d < best[0]: best = (d, px, py, hw)
        d, px, py, hw = best; ux, uy = (c.x - px) / d, (c.y - py) / d; off = hw + SIDEWALK - 4
        blds[bi]['s'] = 'tavern'; blds[bi]['h'] = min(blds[bi]['h'], 150)
        tavern = {'x': round(px + ux * off), 'y': round(py + uy * off), 'a': round(math.atan2(-uy, -ux), 3), 'corner': [round(cx_), round(cy_)]}
        places.append({'n': 'L Street Tavern', 'k': 'tavern', 'x': tavern['x'], 'y': tavern['y'], 'a': tavern['a'], 'st': 'East Eighth Street'})
print('tavern', tavern)

# Boston Dynamics HQ (game fiction): the old Edison Power Station, 776 Summer St at East First
hq = None
if os.path.exists(POIF):
    for el in json.load(open(POIF))['elements']:
        if el.get('tags', {}).get('name') != 'Edison Power Station': continue
        c = el.get('center') or {'lat': el['lat'], 'lon': el['lon']}; ex, ey = ll(c['lat'], c['lon'])
        bi = min(range(len(blds)), key=lambda i: Polygon([(blds[i]['p'][k], blds[i]['p'][k + 1]) for k in range(0, len(blds[i]['p']), 2)]).distance(Point(ex, ey)))
        P_ = Polygon([(blds[bi]['p'][k], blds[bi]['p'][k + 1]) for k in range(0, len(blds[bi]['p']), 2)]); cc = P_.centroid
        dx, dy, a, street = door_for(cc.x, cc.y)
        blds[bi]['s'] = 'hq'; blds[bi]['h'] = max(blds[bi]['h'], 340)
        hq = {'x': dx, 'y': dy, 'a': a, 'c': [round(cc.x), round(cc.y)], 'b': [round(v) for v in P_.bounds], 'st': street}
print('hq', hq)

# landmark buildings: the fort and anything holding a memorial get granite
for b in blds:
    P_ = Polygon([(b['p'][i], b['p'][i + 1]) for i in range(0, len(b['p']), 2)])
    for m in memorials:
        if P_.buffer(20).contains(Point(m['x'], m['y'])): b['s'] = 'granite'; b['h'] = min(b['h'], 200) if m['k'] == 'fort' else b['h']

# ---- turf: real city blocks (faces of the street network) grouped into ~1300x1200-unit turf areas, named by nearby streets
TCW, TCH, TR = 1320, 1200, 40
slen = {}
for a, b, hw, cls, n in edges: slen[names[n]] = slen.get(names[n], 0) + math.hypot(nodes[b][0] - nodes[a][0], nodes[b][1] - nodes[a][1])
cells = {}
for bk in src['blocks']:
    g = tx(poly(bk['p'])).intersection(PLAY).difference(water)
    if g.is_empty or g.area < 6000: continue
    rp = g.representative_point()
    cells.setdefault((int(rp.x // TCW), int(rp.y // TCH)), []).append(g)
turfs = []
for (ci, cj), gs in sorted(cells.items(), key=lambda kv: (kv[0][1], kv[0][0])):
    area = sum(g.area for g in gs)
    if area < 120000: continue                       # slivers and piers aren't worth a war
    U = unary_union(gs); big = max(gs, key=lambda g: g.area); c = big.representative_point()
    near = {0: {}, 1: {}}                            # nearest east-west street and nearest north-south street
    for a, b, hw, cls, n in edges:
        if not names[n] or slen.get(names[n], 0) < 900: continue
        (ax, ay), (bx2, by2) = nodes[a], nodes[b]; L2 = (bx2 - ax) ** 2 + (by2 - ay) ** 2 or 1
        ori = 0 if abs(bx2 - ax) >= abs(by2 - ay) else 1
        t = max(0, min(1, ((c.x - ax) * (bx2 - ax) + (c.y - ay) * (by2 - ay)) / L2)); d = math.hypot(c.x - ax - (bx2 - ax) * t, c.y - ay - (by2 - ay) * t)
        if names[n] not in near[ori] or d < near[ori][names[n]]: near[ori][names[n]] = d
    nm2 = [min(near[o].items(), key=lambda kv: kv[1])[0] for o in (0, 1) if near[o]]
    nm2 = list(dict.fromkeys(nm2))
    short = lambda n: n.replace('East ', 'E ').replace('West ', 'W ').replace(' Street', ' St').replace(' Boulevard', ' Blvd').replace(' Avenue', ' Ave').replace('William J. Day', 'Day').replace(' Road', ' Rd')
    turfs.append({'n': ' & '.join(short(n) for n in nm2), 'c': [round(c.x), round(c.y)], 'p': rings(U, 3), 'bb': [[round(v) for v in g.bounds] for g in gs], 'U': U})
# lookup raster: which turf you're in, streets included (each cell goes to the closest turf within reach)
from shapely import prepared
cols, rows = math.ceil(W / TR), math.ceil(H / TR)
preps = [prepared.prep(t['U'].buffer(70)) for t in turfs]
raster = []
for j in range(rows):
    run, prev, start = [], -1, 0
    for i in range(cols + 1):
        v = -1
        if i < cols:
            pt = Point(i * TR + TR / 2, j * TR + TR / 2)
            best = None
            for k, pr in enumerate(preps):
                if pr.contains(pt):
                    d = turfs[k]['U'].distance(pt)
                    if best is None or d < best[0]: best = (d, k)
            v = best[1] if best else -1
        if v != prev:
            if prev >= 0: run.append([start, i - start, prev])
            prev, start = v, i
    raster.append(run)
seen_n = {}
for t in turfs:
    k = seen_n.get(t['n'], 0); seen_n[t['n']] = k + 1
    if k: t['n'] += ' ' + ['', 'east', 'west', 'north', 'south'][min(k, 4)]
for t in turfs: del t['U']
print('turfs', len(turfs), [t['n'] for t in turfs])

# spawn: on the sidewalk of East Broadway by L Street
bx, by = txp(2441, 1580)
best = min(range(len(nodes)), key=lambda i: math.hypot(nodes[i][0] - bx, nodes[i][1] - by))
spawn = [nodes[best][0] + 70, nodes[best][1] + 70]

out = {
    'meta': {'name': 'South Boston (slice 1)', 'W': W, 'H': H, 'scale': S, 'hscale': HS, 'rot': round(ROT, 3), 'crop_m': CROP,
             'attribution': 'Map data (c) OpenStreetMap contributors, ODbL'},
    'nodes': nodes, 'edges': edges, 'lines': lines,
    'roads': rings(roads), 'walks': rings(walks), 'land': rings(land, 3), 'water': rings(water, 3),
    'parks': [{'k': k, 'p': r} for g, k in parks for r in rings(g)], 'beaches': rings(beaches), 'piers': rings(piers), 'parking': rings(parking),
    'names': names, 'places': places, 'memorials': memorials, 'tavern': tavern, 'hq': hq, 'turfs': turfs, 'turfRaster': {'cell': TR, 'cols': cols, 'rows': rows, 'runs': raster},
    'waterRects': water_rects, 'buildings': blds, 'trees': trees, 'props': props, 'spots': spots, 'labels': labels, 'streets': streets, 'spawn': spawn,
}
json.dump(out, open(OUT, 'w'), separators=(',', ':'))
from collections import Counter
print(f'W x H = {W} x {H} units; nodes {len(nodes)}, edges {len(edges)}, buildings {len(blds)} '
      f'(boxes {sum(len(b["r"]) for b in blds)}), water rects {len(water_rects)}, trees {len(trees)}, props {Counter(p[0] for p in props)}, spots {len(spots)}')
print('places', [(p['n'], p['k']) for p in places]); print('memorials', [(m['k'], m['n']) for m in memorials])
print(f'{os.path.getsize(OUT) / 1e6:.2f} MB')
