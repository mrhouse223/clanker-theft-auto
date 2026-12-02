#!/usr/bin/env python3
"""Render data/southie.json to data/southie-preview.svg so the exported world can be eyeballed in a browser."""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'data', 'southie.json')
OUT = os.path.join(HERE, '..', 'data', 'southie-preview.svg')

d = json.load(open(SRC))
W, H = d['meta']['w'] / 10, d['meta']['h'] / 10


def path(pts):
    return 'M' + ' L'.join(f'{x / 10:.1f},{y / 10:.1f}' for x, y in pts) + ' Z'


def hcol(h):
    t = min(1.0, max(0.0, (h - 4) / 40))
    r, g, b = int(170 - 80 * t), int(165 - 80 * t), int(160 - 60 * t)
    return f'rgb({r},{g},{b})'


ROAD = {'hwy': '#3a3a3a', 'main': '#2b2b2b', 'street': '#2f2f2f', 'service': '#444'}
o = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:.0f} {H:.0f}" width="{W:.0f}" height="{H:.0f}" style="background:#9fb4c8;font-family:sans-serif">']
o.append(f'<rect width="{W:.0f}" height="{H:.0f}" fill="#8e9ba6"/>')
for b in d['blocks']:
    o.append(f'<path d="{path(b["p"])}" fill="#b9b1a4" stroke="none"/>')
for w in d['water']:
    o.append(f'<path d="{path(w["p"])}" fill="{"#3b6f99" if w["k"] == "sea" else "#4a84b3"}"/>')
for p in d['parks']:
    o.append(f'<path d="{path(p["p"])}" fill="{"#6fa15a" if p["k"] == "park" else "#8dbb62"}"/>')
for p in d['beaches']:
    o.append(f'<path d="{path(p["p"])}" fill="#e7d9a6"/>')
for p in d['parking']:
    o.append(f'<path d="{path(p["p"])}" fill="#8f8f8f"/>')
for p in d['piers']:
    o.append(f'<path d="{path(p["p"])}" fill="#a98d6a"/>')
nodes = d['roads']['nodes']
for e in d['roads']['edges']:
    pts = [nodes[e['a']]] + e['p'] + [nodes[e['b']]]
    dstr = 'M' + ' L'.join(f'{x / 10:.1f},{y / 10:.1f}' for x, y in pts)
    o.append(f'<path d="{dstr}" fill="none" stroke="{ROAD[e["c"]]}" stroke-width="{e["w"]}" stroke-linecap="round" stroke-linejoin="round"/>')
for e in d['roads']['edges']:
    if e['c'] in ('main', 'hwy'):
        pts = [nodes[e['a']]] + e['p'] + [nodes[e['b']]]
        dstr = 'M' + ' L'.join(f'{x / 10:.1f},{y / 10:.1f}' for x, y in pts)
        o.append(f'<path d="{dstr}" fill="none" stroke="#e3c64f" stroke-width="0.6" stroke-dasharray="6 5"/>')
for b in d['buildings']:
    o.append(f'<path d="{path(b["p"])}" fill="{hcol(b["h"])}" stroke="#4a4540" stroke-width="0.4"/>')
for t in d['trees']:
    o.append(f'<circle cx="{t[0] / 10:.1f}" cy="{t[1] / 10:.1f}" r="2.5" fill="#2f6b2a"/>')
for p in d['props']:
    c = {'hydrant': '#d33', 'busstop': '#2c6fbb', 'lamp': '#ffd25a', 'signal': '#f80', 'bench': '#8a5a2b', 'box': '#36c'}.get(p['t'], '#000')
    o.append(f'<circle cx="{p["x"] / 10:.1f}" cy="{p["y"] / 10:.1f}" r="1.6" fill="{c}"/>')
for s in d['streets']:
    o.append(f'<text x="{s["x"] / 10:.1f}" y="{s["y"] / 10:.1f}" font-size="9" fill="#111" text-anchor="middle" transform="rotate({s["a"] * 57.3:.0f} {s["x"] / 10:.1f} {s["y"] / 10:.1f})">{s["n"].replace("&", "&amp;")}</text>')
for p in d['pois']:
    o.append(f'<text x="{p["x"] / 10:.1f}" y="{p["y"] / 10:.1f}" font-size="14" font-weight="bold" fill="#fff" stroke="#000" stroke-width="0.6" text-anchor="middle">{p["n"].replace("&", "&amp;")}</text>')
o.append('</svg>')
open(OUT, 'w').write('\n'.join(o))
print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')
