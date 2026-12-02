#!/usr/bin/env python3
"""Turn data/raw/osm.json into data/southie.json: a compact, game-ready description of real South Boston.

Units: metres, origin at the bbox's north-west corner, +x east, +y south (matches the game's sim axes).
Coordinates are quantised to decimetres and stored as integers.
Data (c) OpenStreetMap contributors, ODbL.
"""
import json, math, os, sys
from collections import defaultdict
from shapely.geometry import Polygon, LineString, MultiLineString, Point, box, mapping
from shapely.ops import unary_union, polygonize, linemerge

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, '..', 'data', 'raw', 'osm.json')
OUT = os.path.join(HERE, '..', 'data', 'southie.json')

S, W, N, E = 42.325, -71.065, 42.350, -71.010      # bbox (south, west, north, east)
LAT0 = (S + N) / 2
MX = 111320.0 * math.cos(math.radians(LAT0))          # metres per degree of longitude
MY = 110574.0                                          # metres per degree of latitude

ROAD_CLASS = {
    'motorway': ('hwy', 16), 'motorway_link': ('hwy', 8), 'trunk': ('hwy', 14), 'trunk_link': ('hwy', 8),
    'primary': ('main', 13), 'primary_link': ('main', 8), 'secondary': ('main', 11), 'secondary_link': ('main', 7),
    'tertiary': ('street', 9), 'residential': ('street', 8), 'unclassified': ('street', 8), 'living_street': ('street', 6),
    'service': ('service', 5),
}
PARK_LEISURE = {'park', 'pitch', 'playground', 'garden', 'recreation_ground', 'track', 'stadium', 'dog_park'}
PARK_LANDUSE = {'grass', 'recreation_ground', 'cemetery', 'village_green', 'greenfield', 'meadow'}


def proj(lon, lat):
    return (lon - W) * MX, (N - lat) * MY


def q(v):
    return int(round(v * 10))


def qpts(pts):
    return [[q(x), q(y)] for x, y in pts]


def ring(coords):
    pts = list(coords)
    if pts and pts[0] != pts[-1]:
        pts.append(pts[0])
    return pts


def height_for(tags, area):
    h = tags.get('height')
    if h:
        try:
            return max(3.0, float(str(h).replace('m', '').strip().split(' ')[0]))
        except ValueError:
            pass
    lv = tags.get('building:levels')
    if lv:
        try:
            return max(3.0, float(lv) * 3.3 + 1.0)
        except ValueError:
            pass
    t = tags.get('building', 'yes')
    if t in ('roof', 'shed', 'garage', 'garages', 'carport'):
        return 3.5
    if t in ('church', 'cathedral', 'chapel'):
        return 16.0
    if t in ('industrial', 'warehouse'):
        return 9.0 if area < 1500 else 12.0
    if t in ('commercial', 'retail', 'office'):
        return 7.0 if area < 600 else 14.0
    if t in ('apartments',):
        return 12.0 if area < 800 else 18.0
    if t in ('house', 'detached', 'semidetached_house', 'terrace'):
        return 7.5
    # untagged: South Boston is triple-deckers and brick rows; size is the best hint we have
    if area < 60:
        return 4.0
    if area < 160:
        return 9.5
    if area < 400:
        return 10.5
    if area < 1500:
        return 12.0
    if area < 5000:
        return 15.0
    return 22.0


def style_for(tags, area, h):
    t = tags.get('building', 'yes')
    if t in ('church', 'cathedral', 'chapel'):
        return 'church'
    if t in ('industrial', 'warehouse') or area > 3000:
        return 'warehouse'
    if h >= 30:
        return 'tower'
    if t in ('commercial', 'retail', 'office'):
        return 'storefront'
    if 90 <= area <= 320 and h <= 12:
        return 'triple'
    if area < 90:
        return 'small'
    return 'brick'


def main():
    data = json.load(open(RAW))
    nodes, ways, rels = {}, {}, {}
    for el in data['elements']:
        if el['type'] == 'node':
            nodes[el['id']] = el
        elif el['type'] == 'way':
            ways[el['id']] = el
        else:
            rels[el['id']] = el
    bbox_poly = box(0, 0, (E - W) * MX, (N - S) * MY)
    WIDTH, HEIGHT = bbox_poly.bounds[2], bbox_poly.bounds[3]

    def way_pts(w):
        out = []
        for nid in w.get('nodes', []):
            n = nodes.get(nid)
            if n:
                out.append(proj(n['lon'], n['lat']))
        return out

    # ------------------------------------------------------------ roads -> graph
    road_ways = []
    for w in ways.values():
        tags = w.get('tags', {})
        hw = tags.get('highway')
        if hw not in ROAD_CLASS:
            continue
        if tags.get('area') == 'yes' or tags.get('service') in ('parking_aisle', 'driveway', 'drive-through'):
            continue
        if tags.get('tunnel') in ('yes', 'building_passage'):
            continue
        pts = way_pts(w)
        if len(pts) < 2:
            continue
        road_ways.append((w, pts))
    use_count = defaultdict(int)
    for w, _ in road_ways:
        for nid in w['nodes']:
            use_count[nid] += 1
    node_index = {}
    gnodes = []

    def gnode(nid):
        if nid not in node_index:
            n = nodes[nid]
            node_index[nid] = len(gnodes)
            gnodes.append(proj(n['lon'], n['lat']))
        return node_index[nid]

    edges = []
    for w, pts in road_ways:
        tags = w['tags']
        cls, width = ROAD_CLASS[tags['highway']]
        lanes = tags.get('lanes')
        if lanes:
            try:
                width = max(width, float(lanes) * 3.3 + 1)
            except ValueError:
                pass
        oneway = tags.get('oneway') in ('yes', '1', 'true') or tags['highway'].startswith('motorway')
        bridge = tags.get('bridge') in ('yes', 'viaduct')
        name = tags.get('name', '')
        ids = w['nodes']
        seg = [ids[0]]
        for i in range(1, len(ids)):
            seg.append(ids[i])
            last = i == len(ids) - 1
            if use_count[ids[i]] > 1 or last:
                pts_seg = [proj(nodes[n]['lon'], nodes[n]['lat']) for n in seg if n in nodes]
                line = LineString(pts_seg)
                if line.length > 0.5 and line.intersects(bbox_poly):
                    a, b = gnode(seg[0]), gnode(seg[-1])
                    if a != b:
                        edges.append({'a': a, 'b': b, 'w': round(width, 1), 'c': cls, 'n': name, 'o': 1 if oneway else 0, 'br': 1 if bridge else 0, 'p': qpts(pts_seg[1:-1])})
                seg = [ids[i]]
    # drop graph nodes outside the bbox (and edges touching them)
    inside = [bbox_poly.buffer(40).contains(Point(p)) for p in gnodes]
    remap, kept = {}, []
    for i, p in enumerate(gnodes):
        if inside[i]:
            remap[i] = len(kept)
            kept.append(p)
    edges = [dict(e, a=remap[e['a']], b=remap[e['b']]) for e in edges if e['a'] in remap and e['b'] in remap]
    gnodes = kept

    # ------------------------------------------------------------ buildings
    def poly_from_way(w):
        pts = way_pts(w)
        if len(pts) < 3:
            return None
        try:
            pg = Polygon(ring(pts))
            if not pg.is_valid:
                pg = pg.buffer(0)
            return pg if pg.area > 4 else None
        except Exception:
            return None

    buildings = []
    seen_ways = set()
    for r in rels.values():
        tags = r.get('tags', {})
        if 'building' not in tags or tags.get('type') != 'multipolygon':
            continue
        outers = [poly_from_way(ways[m['ref']]) for m in r.get('members', []) if m['type'] == 'way' and m.get('role') == 'outer' and m['ref'] in ways]
        for m in r.get('members', []):
            if m['type'] == 'way':
                seen_ways.add(m['ref'])
        for pg in outers:
            if pg and bbox_poly.contains(pg.centroid):
                h = height_for(tags, pg.area)
                buildings.append((pg, tags, h))
    for w in ways.values():
        tags = w.get('tags', {})
        if 'building' not in tags or w['id'] in seen_ways:
            continue
        pg = poly_from_way(w)
        if not pg or not bbox_poly.contains(pg.centroid):
            continue
        buildings.append((pg, tags, height_for(tags, pg.area)))
    bld_out = []
    for pg, tags, h in buildings:
        ext = list(pg.exterior.coords)[:-1]
        if len(ext) > 60:
            pg2 = pg.simplify(0.4, preserve_topology=True)
            ext = list(pg2.exterior.coords)[:-1]
        b = {'p': qpts(ext), 'h': round(h, 1), 's': style_for(tags, pg.area, h)}
        if tags.get('name'):
            b['n'] = tags['name']
        if tags.get('building:colour'):
            b['col'] = tags['building:colour']
        if tags.get('roof:shape') in ('gabled', 'hipped', 'pyramidal'):
            b['roof'] = tags['roof:shape']
        bld_out.append(b)

    # ------------------------------------------------------------ land cover
    def area_polys(pred):
        out = []
        for w in ways.values():
            tags = w.get('tags', {})
            if not pred(tags):
                continue
            pg = poly_from_way(w)
            if pg:
                pg = pg.intersection(bbox_poly)
                if not pg.is_empty:
                    out.append((pg, tags))
        for r in rels.values():
            tags = r.get('tags', {})
            if not pred(tags) or r.get('type') != 'multipolygon' and tags.get('type') != 'multipolygon':
                continue
            for m in r.get('members', []):
                if m['type'] == 'way' and m.get('role') == 'outer' and m['ref'] in ways:
                    pg = poly_from_way(ways[m['ref']])
                    if pg:
                        pg = pg.intersection(bbox_poly)
                        if not pg.is_empty:
                            out.append((pg, tags))
        return out

    def explode(geom):
        if geom.geom_type == 'Polygon':
            return [geom]
        if geom.geom_type in ('MultiPolygon', 'GeometryCollection'):
            return [g for g in geom.geoms if g.geom_type == 'Polygon']
        return []

    water = area_polys(lambda t: t.get('natural') == 'water' or t.get('landuse') in ('reservoir', 'basin') or t.get('waterway') in ('riverbank', 'dock'))
    # Sea: close the coastline against the bbox and keep the faces that hold no road nodes.
    coast = [LineString(way_pts(w)) for w in ways.values() if w.get('tags', {}).get('natural') == 'coastline' and len(way_pts(w)) >= 2]
    sea = []
    if coast:
        # OSM coastlines run with land on the LEFT (in an x-east / y-north frame). Our y axis points south,
        # so land is on the right here. Classify each face by probing a point just off a coastline segment it shares.
        clipped = [c.intersection(bbox_poly) for c in coast]
        segs = []
        for g in clipped:
            parts = list(g.geoms) if hasattr(g, 'geoms') else [g]
            for ln in parts:
                if ln.geom_type != 'LineString':
                    continue
                cs = list(ln.coords)
                for i in range(len(cs) - 1):
                    segs.append((cs[i], cs[i + 1]))
        faces = list(polygonize(unary_union([LineString(sg) for sg in segs] + [bbox_poly.exterior])))
        from shapely.strtree import STRtree
        seg_lines = [LineString(sg) for sg in segs]
        tree = STRtree(seg_lines)
        for f in faces:
            if f.area < 50:
                continue
            boundary = f.exterior
            verdict = None
            for idx in tree.query(boundary):
                sg = segs[idx]
                mid = ((sg[0][0] + sg[1][0]) / 2, (sg[0][1] + sg[1][1]) / 2)
                if boundary.distance(Point(mid)) > 0.3:
                    continue
                dx, dy = sg[1][0] - sg[0][0], sg[1][1] - sg[0][1]
                L = math.hypot(dx, dy) or 1.0
                # right-hand side in our south-pointing frame == land; probe the left side: water
                px, py = mid[0] - (-dy / L) * 0.8, mid[1] - (dx / L) * 0.8
                inside = f.contains(Point(px, py))
                verdict = 'land' if inside else 'sea'
                break
            if verdict == 'sea':
                sea.append(f)
    water_out = [{'p': qpts(list(pg.exterior.coords)[:-1]), 'k': 'sea'} for pg in sea]
    for pg, tags in water:
        for g in explode(pg):
            water_out.append({'p': qpts(list(g.simplify(0.5).exterior.coords)[:-1]), 'k': 'water', 'n': tags.get('name', '')})

    parks = []
    for pg, tags in area_polys(lambda t: t.get('leisure') in PARK_LEISURE or t.get('landuse') in PARK_LANDUSE):
        for g in explode(pg):
            if g.area > 150:
                kind = 'pitch' if tags.get('leisure') in ('pitch', 'track', 'stadium') else 'park'
                parks.append({'p': qpts(list(g.simplify(0.5).exterior.coords)[:-1]), 'k': kind, 'n': tags.get('name', ''), 'sport': tags.get('sport', '')})
    beaches = [{'p': qpts(list(g.simplify(0.5).exterior.coords)[:-1]), 'n': tags.get('name', '')} for pg, tags in area_polys(lambda t: t.get('natural') in ('beach', 'sand')) for g in explode(pg) if g.area > 100]
    parking = [{'p': qpts(list(g.simplify(0.5).exterior.coords)[:-1])} for pg, tags in area_polys(lambda t: t.get('amenity') == 'parking' and t.get('parking') not in ('underground', 'multi-storey')) for g in explode(pg) if g.area > 200]
    piers = []
    for w in ways.values():
        tags = w.get('tags', {})
        if tags.get('man_made') not in ('pier', 'breakwater', 'groyne', 'quay'):
            continue
        pts = way_pts(w)
        if len(pts) < 2:
            continue
        if tags.get('area') == 'yes' or (len(pts) > 3 and pts[0] == pts[-1]):
            pg = poly_from_way(w)
            geom = pg if pg else None
        else:
            geom = LineString(pts).buffer(float(tags.get('width', 4)) / 2, cap_style=2)
        if geom is None:
            continue
        geom = geom.intersection(bbox_poly)
        for g in explode(geom):
            piers.append({'p': qpts(list(g.simplify(0.5).exterior.coords)[:-1]), 'n': tags.get('name', ''), 'k': tags.get('man_made')})

    # ------------------------------------------------------------ blocks (faces of the street network)
    road_lines = []
    for e in edges:
        pts = [gnodes[e['a']]] + [(x / 10, y / 10) for x, y in e['p']] + [gnodes[e['b']]]
        if e['c'] != 'service':
            road_lines.append(LineString(pts))
    blocks = []
    if road_lines:
        net = unary_union(road_lines + [bbox_poly.exterior])
        sea_union = unary_union(sea) if sea else None
        for f in polygonize(net):
            if f.area < 400 or f.area > 400000:
                continue
            if sea_union is not None and sea_union.contains(f.centroid):
                continue
            blocks.append({'p': qpts(list(f.simplify(1.0).exterior.coords)[:-1]), 'a': round(f.area)})

    # ------------------------------------------------------------ points: POIs, props, trees
    pois, props, trees = [], [], []
    for n in nodes.values():
        tags = n.get('tags')
        if not tags:
            continue
        x, y = proj(n['lon'], n['lat'])
        if not (0 <= x <= WIDTH and 0 <= y <= HEIGHT):
            continue
        if tags.get('emergency') == 'fire_hydrant':
            props.append({'t': 'hydrant', 'x': q(x), 'y': q(y)})
        elif tags.get('highway') == 'bus_stop':
            props.append({'t': 'busstop', 'x': q(x), 'y': q(y), 'n': tags.get('name', '')})
        elif tags.get('highway') == 'street_lamp':
            props.append({'t': 'lamp', 'x': q(x), 'y': q(y)})
        elif tags.get('highway') == 'traffic_signals':
            props.append({'t': 'signal', 'x': q(x), 'y': q(y)})
        elif tags.get('amenity') == 'bench':
            props.append({'t': 'bench', 'x': q(x), 'y': q(y)})
        elif tags.get('amenity') == 'post_box':
            props.append({'t': 'box', 'x': q(x), 'y': q(y)})
        elif tags.get('natural') == 'tree':
            trees.append([q(x), q(y)])
        elif tags.get('name') and (tags.get('historic') or tags.get('tourism') or tags.get('memorial')):
            pois.append({'x': q(x), 'y': q(y), 'n': tags['name'], 'k': tags.get('historic') or tags.get('tourism')})
    for w in ways.values():
        tags = w.get('tags', {})
        if tags.get('name') and (tags.get('historic') or tags.get('tourism') or tags.get('natural') == 'beach'):
            pg = poly_from_way(w)
            if pg and bbox_poly.contains(pg.centroid):
                c = pg.centroid
                pois.append({'x': q(c.x), 'y': q(c.y), 'n': tags['name'], 'k': tags.get('historic') or tags.get('tourism') or 'beach'})
    for p in parks:
        if p['n']:
            pg = Polygon([(x / 10, y / 10) for x, y in p['p']])
            c = pg.representative_point()
            pois.append({'x': q(c.x), 'y': q(c.y), 'n': p['n'], 'k': 'park'})
    # named streets, once each, at the midpoint of their longest edge (for labels)
    longest = {}
    for e in edges:
        if not e['n']:
            continue
        pts = [gnodes[e['a']]] + [(x / 10, y / 10) for x, y in e['p']] + [gnodes[e['b']]]
        L = LineString(pts).length
        if e['n'] not in longest or L > longest[e['n']][0]:
            longest[e['n']] = (L, pts)
    streets = []
    for name, (L, pts) in longest.items():
        if L < 60:
            continue
        mid = LineString(pts).interpolate(0.5, normalized=True)
        i = len(pts) // 2
        ang = math.atan2(pts[min(i + 1, len(pts) - 1)][1] - pts[max(i - 1, 0)][1], pts[min(i + 1, len(pts) - 1)][0] - pts[max(i - 1, 0)][0])
        streets.append({'x': q(mid.x), 'y': q(mid.y), 'n': name, 'a': round(ang, 2)})

    out = {
        'meta': {'name': 'South Boston', 'bbox': [S, W, N, E], 'origin': {'lat': N, 'lon': W}, 'units': 'dm', 'w': q(WIDTH), 'h': q(HEIGHT),
                 'attribution': 'Map data (c) OpenStreetMap contributors, ODbL'},
        'roads': {'nodes': qpts(gnodes), 'edges': edges},
        'buildings': bld_out, 'water': water_out, 'parks': parks, 'beaches': beaches, 'piers': piers, 'parking': parking,
        'blocks': blocks, 'pois': pois, 'streets': streets, 'props': props, 'trees': trees,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    size = os.path.getsize(OUT)
    print(f'area {WIDTH:.0f} x {HEIGHT:.0f} m | nodes {len(gnodes)} edges {len(edges)} | buildings {len(bld_out)} | water {len(water_out)} parks {len(parks)} beaches {len(beaches)} piers {len(piers)} parking {len(parking)} | blocks {len(blocks)} | pois {len(pois)} streets {len(streets)} props {len(props)} trees {len(trees)}')
    print(f'wrote {OUT} ({size / 1024:.0f} KB)')
    hs = sorted(b['h'] for b in bld_out)
    print('height p10/p50/p90:', hs[len(hs) // 10], hs[len(hs) // 2], hs[len(hs) * 9 // 10], '| styles:', {s: sum(1 for b in bld_out if b['s'] == s) for s in set(b['s'] for b in bld_out)})


if __name__ == '__main__':
    main()
