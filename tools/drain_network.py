"""Turn the mapped storm drains into a network the flood simulation can use, and add figures to each ward.

    python tools/drain_network.py          (run after build_layers.py and open_data.py)

Drains: the Smart City layer has lines only, with no width, depth or flow direction. Direction is worked out here:
every mapped drain cell is routed, along mapped drains only, to the lowest point its drain can reach.
Needs: geopandas numpy.
"""
import json, os, heapq, collections, math
import numpy as np, geopandas as gpd
L = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'layers'); p = lambda n: os.path.join(L, n); UTM = 'EPSG:32644'
M = json.load(open(p('sim.json'))); H, W, d = M['rows'], M['cols'], M['cell']
T = np.fromfile(p('sim_terrain.bin'), '<u2').reshape(H, W); Z = T / 50 + 500.; ON = T != 65535; C = np.fromfile(p('sim_cells.bin'), 'u1').reshape(3, H, W); RIVER = C[2] & 2 > 0; CITY = C[2] & 1 > 0
read = lambda n: gpd.read_file(p(n + '.geojson')).to_crs(UTM)

# ------------------------------------------------------------------ drains
dr = read('drains'); dr = dr[~dr.stw_name.fillna('').isin(['Under Ground Sewer Line', 'River', 'River/Nala'])]     # sewers and rivers are not storm drains
lines = [g for x in dr.geometry for g in (x.geoms if x.geom_type.startswith('Multi') else [x])]
cell = lambda x, y: int((M['y0'] - y) // d) * W + int((x - M['x0']) // d)
paths, near = [], collections.defaultdict(set)
for g in lines:                                              # points every 5 m and at bends, with the grid cell each falls in
    s = sorted({0., g.length} | {float(i) for i in range(5, int(g.length), 5)}); q = [g.interpolate(k) for k in s]; k = [cell(a.x, a.y) for a in q]
    if not all(ON.ravel()[k]): continue
    paths.append((q, k))
    for a, b in zip(k, k[1:]):
        if a != b: near[a].add(b); near[b].add(a)
    near[k[0]]
z = Z.ravel(); dist = lambda a, b: d * math.hypot(a // W - b // W, a % W - b % W)
seen, down, inv = set(), {}, {}; outs = []
for s in near:                                               # one drain system at a time
    if s in seen: continue
    q, sys_ = [s], {s}
    while q:
        for b in near[q.pop()]:
            if b not in sys_: sys_.add(b); q.append(b)
    seen |= sys_; river = [c for c in sys_ if RIVER.ravel()[c]]; low = min(sys_, key=lambda c: z[c]); ends = set(river) | {low}
    outs += list(ends); heap = [(z[c], c) for c in ends]; done = set(ends); heapq.heapify(heap)
    for c in ends: down[c] = -1; inv[c] = z[c]
    while heap:                                              # flood upwards from the outlets: each cell drains the way it was reached
        e, c = heapq.heappop(heap)
        for b in near[c]:
            if b not in done: done.add(b); down[b] = c; heapq.heappush(heap, (max(e, z[b]), b))
def depth(c):
    n = 0
    while down[c] >= 0: c = down[c]; n += 1
    return n
order = sorted(down, key=depth, reverse=True)                 # upstream cells first
SMIN = .003                                                  # least fall of a drain: 3 m in 1 km (assumed)
raw = {c: (z[c] - z[down[c]]) / dist(c, down[c]) for c in order if down[c] >= 0}
links = [(c, down[c], round(min(.1, max(SMIN, raw[c])), 4)) for c in order if down[c] >= 0]
show = []
for q, k in paths:                                           # the real lines, cut and turned to run downstream, with their cells
    run = None; ll = gpd.GeoSeries(q, crs=UTM).to_crs(4326); pts = [[round(a.x, 6), round(a.y, 6)] for a in ll]
    ahead = [1 if down[a] == b else -1 if down[b] == a else 0 for a, b in zip(k, k[1:])]
    for i in range(len(ahead)):                              # steps inside one cell take the direction of the next step that leaves it
        if k[i] == k[i + 1]: ahead[i] = next((ahead[j] for j in range(i, len(ahead)) if k[j] != k[j + 1]), None) or next((ahead[j] for j in range(i, -1, -1) if k[j] != k[j + 1]), 0)
    i = 0
    while i < len(ahead):
        j = i
        while j < len(ahead) and ahead[j] == ahead[i]: j += 1
        if ahead[i] and j > i:
            a = list(range(i, j + 1)); a = a if ahead[i] > 0 else a[::-1]
            keep = [a[0]] + [n for m, n in enumerate(a[1:-1], 1) if m % 3 == 0] + [a[-1]]; show.append([[pts[n] for n in keep], [k[n] for n in keep]])
        i = j
json.dump(dict(links=[x for l in links for x in l], lines=show), open(p('drain_network.json'), 'w'), separators=(',', ':'))
print('drain cells', len(near), 'links', len(links), 'systems', sum(v == -1 for v in down.values()), 'outlets', 'at rivers', sum(bool(RIVER.ravel()[c]) for c in set(outs)), 'km', round(sum(g.length for g in lines) / 1000, 1))
print('links that needed the least fall', round(np.mean([v < SMIN for v in raw.values()]), 2), 'lines', len(show), os.path.getsize(p('drain_network.json')) // 1024, 'KB')

raw_ = gpd.read_file(p('drains.geojson')); raw_['m'] = raw_.to_crs(UTM).length.round().astype(int); os.remove(p('drains.geojson')); raw_.to_file(p('drains.geojson'), driver='GeoJSON', COORDINATE_PRECISION=6)      # length, for the pop-up

# ------------------------------------------------------------------ wards: figures for the part inside the city outline
w = gpd.read_file(p('wards.geojson')); w = w[[c for c in ('ward_no', 'ward_name', 'geometry') if c in w]]; u = w.to_crs(UTM).reset_index(drop=True)
inside = lambda pts: gpd.sjoin(pts[['geometry']], u, predicate='within').index_right.value_counts()
A = read('areas'); A = A[A.group != 'dropped']; R = {str(r['ward']): r for r in json.load(open(p('roofs.json')))['wards']}
n = {k: inside(read(f)) for k, f in (('homes', 'settlements'), ('wells', 'tubewells'), ('tanks', 'water_tanks'), ('reports', 'reported_places'))}
pk = read('parks'); pk['geometry'] = pk.representative_point(); n['parks'] = inside(pk)
from rasterio.features import rasterize; from rasterio.transform import Affine
wid = rasterize([(g, i + 1) for i, g in enumerate(u.geometry)], (H, W), transform=Affine(d, 0, M['x0'], 0, -d, M['y0']))
for i, g in enumerate(u.geometry):
    r = R.get(str(int(u.ward_no[i]))) or {}
    w.loc[i, 'km2'] = round(g.area / 1e6, 2); w.loc[i, 'signal_ha'] = round(A.intersection(g).area.sum() / 1e4, 1); w.loc[i, 'drain_km'] = round(dr.intersection(g).length.sum() / 1000, 1)
    w.loc[i, 'elev'] = round(float(np.median(Z[(wid == i + 1) & CITY]))) if ((wid == i + 1) & CITY).any() else None
    w.loc[i, 'buildings'] = r.get('buildings'); w.loc[i, 'roof_ha'] = r.get('roof_ha')
    for k in n: w.loc[i, k] = int(n[k].get(i, 0))
for k in n: w[k] = w[k].astype(int)
w['buildings'] = w.buildings.astype('Int64'); os.remove(p('wards.geojson')); w.to_file(p('wards.geojson'), driver='GeoJSON', COORDINATE_PRECISION=5, RFC7946='YES')
print(w.drop(columns='geometry').head(4).to_string()); print('sums', w[['km2', 'signal_ha', 'drain_km', 'buildings', 'homes', 'wells', 'parks']].sum().to_dict(), 'no roof data', w.buildings.isna().sum())
