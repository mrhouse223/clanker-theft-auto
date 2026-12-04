#!/usr/bin/env python3
"""Fetch shops, bars, restaurants and memorials for the real South Boston slice -> data/raw/osm-pois.json (gitignored).
Data (c) OpenStreetMap contributors, ODbL."""
import json, os, sys, requests
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', 'data', 'raw', 'osm-pois.json')
S, W, N, E = 42.325, -71.050, 42.343, -71.005
Q = f"""[out:json][timeout:120];
( nwr["shop"]({S},{W},{N},{E}); nwr["amenity"~"bar|pub|restaurant|fast_food|cafe|pharmacy|bank|fuel|ice_cream"]({S},{W},{N},{E});
  nwr["historic"]({S},{W},{N},{E}); nwr["memorial"]({S},{W},{N},{E}); nwr["tourism"~"artwork|attraction|museum"]({S},{W},{N},{E}); );
out center tags;"""
if os.path.exists(OUT) and '--force' not in sys.argv: print('cached', OUT); sys.exit()
import time
for url in ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter']:
    for attempt in range(2):
        try:
            r = requests.post(url, data={'data': Q}, timeout=180, headers={'User-Agent': 'cta-map-pipeline/0.1'})
            if r.status_code == 200:
                d = r.json(); json.dump(d, open(OUT, 'w')); print('saved', len(d['elements']), 'elements from', url); sys.exit()
            print(url, r.status_code)
        except Exception as ex: print(url, ex)
        time.sleep(4)
sys.exit('all Overpass servers failed')
