#!/usr/bin/env python3
"""Fetch OpenStreetMap data for the South Boston bounding box via the Overpass API.

Writes data/raw/osm.json (gitignored). Re-run with --force to refresh.
Data (c) OpenStreetMap contributors, ODbL.
"""
import json, os, sys, time
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'data', 'raw', 'osm.json')

# south, west, north, east
BBOX = (42.325, -71.065, 42.350, -71.010)

QUERY = """
[out:json][timeout:180];
(
  way["highway"]({s},{w},{n},{e});
  way["building"]({s},{w},{n},{e});
  relation["building"]({s},{w},{n},{e});
  way["natural"~"water|coastline|beach|sand|wood"]({s},{w},{n},{e});
  relation["natural"~"water"]({s},{w},{n},{e});
  way["waterway"]({s},{w},{n},{e});
  way["leisure"~"park|pitch|playground|garden|marina|beach_resort|track|stadium"]({s},{w},{n},{e});
  relation["leisure"~"park"]({s},{w},{n},{e});
  way["landuse"]({s},{w},{n},{e});
  way["man_made"~"pier|breakwater|groyne|quay|bridge"]({s},{w},{n},{e});
  way["amenity"~"parking"]({s},{w},{n},{e});
  node["highway"~"bus_stop|crossing|traffic_signals|street_lamp"]({s},{w},{n},{e});
  node["emergency"="fire_hydrant"]({s},{w},{n},{e});
  node["amenity"~"bench|waste_basket|post_box|bicycle_parking"]({s},{w},{n},{e});
  node["natural"="tree"]({s},{w},{n},{e});
  node["historic"]({s},{w},{n},{e});
  way["historic"]({s},{w},{n},{e});
  node["tourism"~"attraction|viewpoint|artwork"]({s},{w},{n},{e});
);
(._;>;);
out body;
"""

ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
]


def main():
    force = '--force' in sys.argv
    if os.path.exists(OUT) and not force:
        print('cached:', OUT, os.path.getsize(OUT) // 1024, 'KB (use --force to refresh)')
        return
    s, w, n, e = BBOX
    q = QUERY.format(s=s, w=w, n=n, e=e)
    last = None
    for url in ENDPOINTS:
        for attempt in range(3):
            try:
                print('querying', url, 'attempt', attempt + 1)
                r = requests.post(url, data={'data': q}, timeout=240, headers={'User-Agent': 'cta-map-pipeline/0.1'})
                if r.status_code == 200:
                    data = r.json()
                    os.makedirs(os.path.dirname(OUT), exist_ok=True)
                    with open(OUT, 'w') as f:
                        json.dump(data, f)
                    els = data.get('elements', [])
                    kinds = {}
                    for el in els:
                        kinds[el['type']] = kinds.get(el['type'], 0) + 1
                    print('saved', OUT, os.path.getsize(OUT) // 1024, 'KB', kinds)
                    return
                last = f'HTTP {r.status_code}: {r.text[:200]}'
                print(last)
                time.sleep(5 * (attempt + 1))
            except Exception as ex:  # network hiccups, rate limits
                last = str(ex)
                print('error:', last)
                time.sleep(5 * (attempt + 1))
    print('failed:', last)
    sys.exit(1)


if __name__ == '__main__':
    main()
