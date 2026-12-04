# Real South Boston: build plan

Goal: replace the procedural "South Boston" turf with a 3D recreation of the real neighborhood (Broadway, the Point, City Point, Castle Island, Carson Beach, Dorchester Heights, the Seaport edge), playable in the existing engine on desktop and phone.

Status: **slice 1 is the live South Boston** (Broadway from Dorchester St to L St, City Point, Castle Island). `play.html?map=grid` brings back the old grid map. The opening, the rent mission (step 1: launch $TYLER with Derek Lane at the real bar nearest the spawn), the four $TYLER story missions and Luclanka's six errands all run on the real map.

Slice 1 (`tools/build_slice.py` -> `data/southie-slice.json`; shops/memorials from `tools/fetch_pois.py`): 6 game units per metre (heights x14), rotated 1.4 deg so the street grid lines up with the axes. Real footprints are extruded and merged per 2400-unit chunk; collision uses box covers. Roads, sidewalks, parks, beach, piers and land are polygon meshes. Real shops keep their location and type but get parody names (e.g. 7-Eleven -> 6-Twelve); convenience stores are enterable packies, plus 8 generic corner spas. Memorials: Dorchester Heights, Farragut, the Vietnam Memorial, Fort Independence. The HUD shows the street (or corner) you're on. Turf wars run on real blocks: the city blocks between real streets are grouped into 44 turf areas named by their cross streets (e.g. "E Fourth St & L St"), with a lookup raster so the streets around a turf count as part of it. Wars, counterattacks, income, crew spawns and the boss (at half the turfs) all work as on the grid map; progress saves under `southie:real`. Boston Dynamics HQ is the old Edison Power Station (776 Summer St at East First): repainted white with signage, twin stacks, a flag, floodlights, a guard booth and fence, 4 guards on post. The HQ door is locked until you own half the turfs; then Big Sully and 6 of his crew wait inside the hall (old turbines, a robot assembly line, crates), which is an interior like L Street Tavern (`w.interiors`, entered with B/A at the door).

Slice 1 (`tools/build_slice.py` -> `data/southie-slice.json`): 6 game units per metre (heights x14), rotated 1.4 deg so the street grid lines up with the axes. Real footprints are extruded and merged per 2400-unit chunk; collision uses box covers of the footprints. Roads, sidewalks, parks, beach, piers and land are polygon meshes. Traffic, pedestrians and gangs spawn from streets near the player. Not yet on the real map: the story and missions, turf wars, stores, and the HQ (Boston Dynamics are placed at City Point for now). Rebuild with `tools/.venv/bin/python tools/build_slice.py`.

Run it:

```bash
tools/.venv/bin/python tools/fetch_osm.py      # Overpass -> data/raw/osm.json (cached; --force to refresh)
tools/.venv/bin/python tools/build_world.py    # -> data/southie.json (1.2 MB, 350 KB gzipped)
tools/.venv/bin/python tools/preview_svg.py    # -> data/southie-preview.svg, view via data/preview.html
```

Set up once with `python3 -m venv tools/.venv && tools/.venv/bin/pip install shapely requests`.

What `data/southie.json` holds (all coordinates in decimetres from the bbox's NW corner, +x east, +y south): a road graph (1,453 nodes / 1,919 edges with class, width, name, one-way, bridge and shape points), 6,641 building footprints with estimated heights and a style tag (triple / brick / small / storefront / warehouse / tower / church), sea and water polygons, 134 parks and pitches, Carson Beach, 42 piers, 133 parking lots, 538 city blocks (faces of the street network, for turf), 66 POIs, 226 street-label anchors, 783 props (hydrants, bus stops, lamps, signals, benches) and 460 mapped trees.

Known gaps: heights are estimates for 94% of buildings (OSM has `height`/`building:levels` on only ~380); the BPDA 3D model or MassGIS LiDAR heights would fix that. The west edge of the bbox includes Fort Point Channel and the I-93 interchange; trim to lon -71.058 if we want strictly Southie.


## 1. Where the geometry comes from

Google Earth and Apple Maps are the visual reference (what the blocks, storefronts, piers and landmarks look like), not the data source. Their 3D meshes and imagery can't be extracted or redistributed under their terms, and a public GitHub Pages game needs clean data. Massachusetts is unusually well covered by open data, so we don't need them for geometry:

| Need | Source | Notes |
|---|---|---|
| Building footprints + heights | **MassGIS Building Structures (2-D)** with LiDAR-derived heights; **BPDA 3-D Smart Model** (Boston Planning & Development Agency, free citywide 3D in OBJ/SketchUp/CityGML) | BPDA model already has roofs and massing for every block in Southie |
| Roads, sidewalks, one-ways, names | **OpenStreetMap** via the Overpass API | Also parks, piers, beaches, the harbor edge, bus stops, hydrants (sparse), shops/POIs |
| Terrain (Dorchester Heights, Telegraph Hill) | **MassGIS LiDAR DEM** (1 m) | Southie is mostly flat; the hill matters for the monument view |
| Water / coastline | OSM `natural=water` + MassGIS hydrography | Pleasure Bay, Reserved Channel, Fort Point Channel |
| Street-level look | Google Earth 3D, Apple Maps Look Around, our own photos | Hand-authored: brick colors, triple-decker proportions, storefront signage style, L Street bathhouse, Fort Independence |

Everything above is free to use and redistribute with attribution (OSM: ODbL, MassGIS/BPDA: open government data). Attribution line goes in the README and the landing page footer.

## 2. Scope

Bounding box to start (lon/lat): west -71.065 (Broadway bridge / A St), east -71.010 (Castle Island), south 42.325 (Carson Beach / Old Colony), north 42.350 (Reserved Channel). Roughly 4.5 km x 2.8 km, about 6,000 buildings. The engine's current world is 3,200 x 3,200 units for one 8x8 grid; a 1 unit = 1 m scale puts Southie at ~4,500 x 2,800 units, which the renderer can handle if buildings are instanced and chunked.

Suggested first milestone: Broadway from Dorchester St to L St plus the Point and Castle Island (about a quarter of the area). Prove the pipeline and the feel, then widen.

## 3. Pipeline (offline, Python, run once; output committed as data)

1. `fetch_osm.py`: Overpass query for the bbox (highways, buildings, landuse, natural, amenity, shop). Cache raw JSON under `data/raw/` (gitignored).
2. `fetch_bpda.py` (optional first pass): pull the BPDA 3-D model tiles covering the bbox, or start with MassGIS footprints + heights only (simpler, LOD1 extrusions).
3. `project.py`: WGS84 -> local meters (UTM 19N or a simple equirectangular centered on the bbox), origin at the south-west corner so the game's +x is east and +y is south (matches current sim axes).
4. `build_world.py`:
   - Roads: OSM ways -> a graph of nodes/edges with width by `highway` class (Broadway 4 lanes, side streets 2). This replaces the 8x8 grid graph; the traffic AI already drives a node/edge graph.
   - Buildings: footprints as polygons + height (meters) + a style tag (triple-decker, brick row, warehouse, tower, church) inferred from height/area/OSM tags, which drives colors and window textures.
   - Land: parks, beaches, water polygons, piers; the Castle Island causeway.
   - Blocks: polygons enclosed by roads, for the turf system (one owner per real block instead of per grid cell).
   - Props: hydrants, benches, bus stops where OSM has them; otherwise sprinkle procedurally along sidewalks.
5. `export.py`: write `data/southie.json` (or a compact binary): projected polylines/polygons with heights, quantized to 0.1 m. Target under ~2 MB gzipped so it loads fast on a phone.

Dependencies to install when we start: `pip install shapely pyproj requests` (none of them are installed today; GDAL/ogr2ogr is not installed either and we can avoid it). Node 22 is available if we want the pipeline in JS instead.

## 4. Engine changes needed

The current engine assumes a grid city. Real geometry needs these generalizations (all in `js/game.js` and `js/render3d.js`):

- **World loader**: a `buildWorldFromData(json)` path next to `buildWorld(zone)`; zone entry gets `gen: 'real'` and a data URL.
- **Collision**: buildings are axis-aligned rects today. Real footprints are arbitrary polygons, so either (a) decompose each footprint into a few oriented boxes, or (b) rasterize footprints into a 2 m collision grid and keep the existing circle-vs-grid pushes. (b) is simpler and fast; the spatial grid code already exists.
- **Roads**: the graph is already generic; road rendering (2D and the baked ground texture) needs per-edge widths and polyline joins instead of straight grid segments. Crosswalks/markings only at real intersections.
- **Turf**: `blockAt(x, y)` becomes point-in-polygon over block polygons (precompute a lookup grid). Minimap tint uses the block polygons.
- **Rendering**: thousands of buildings means one merged mesh per chunk (say 200 m tiles) per material, built once; LOD by dropping roof details beyond ~800 m; frustum culling per chunk. Window textures keep working via UV scaling per face. Landmarks (Fort Independence, the L Street bathhouse, Dorchester Heights monument, Sullivan's) get hand-built models.
- **Ground texture**: bake per chunk instead of one 3072 px canvas for the whole map.
- **Spawning / AI**: `randomRoadPoint` and `findSpawn` already work off the graph. Block-based wars and attacks need the polygon blocks. The mountain-style special cases stay.
- **Scale**: robots are ~68 units tall now (1 unit = 1.8 cm). For a real-scale city, either keep the world at 1 unit = 1 m and scale robots to ~1.2 units (physics constants change), or scale the city data up by ~55x to keep current numbers. Scaling the data is the smaller change; decide before writing the exporter.

## 5. Open questions (decide when we start)

1. Fidelity target: LOD1 "massing with good textures" (fast, weeks of work) or full BPDA roofs plus hand-modeled landmarks (much more work)?
2. Scale choice (see above).
3. Keep the other six procedural turfs as they are, or make South Boston the whole game?
4. Real place names and businesses: street and park names are fine; avoid real business names and logos on storefronts.
5. Mobile budget: how low do we go? The current game runs on phones; a real city will need chunked loading to keep that.

## 6. What's already in place

- A working node/edge road graph, traffic AI, spatial grid collision, baked ground textures, instanced trees/lamps, merged robot meshes, chunk-friendly particle systems.
- Zone data drives everything (`js/zones.js`), so a `gen: 'real'` zone slots in without touching the others.
