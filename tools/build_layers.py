"""Build every web layer of the dashboard from the research files.

    python tools/build_layers.py "<paper work folder>"

Nothing is invented here: each output is a clip, a re-projection or a count of the
December 2026 research layers. Needs: rasterio geopandas scipy numba pillow tippecanoe.
Grid: WGS 84 / UTM 44N, 29.542 m cells, the grid of ML_ready_TIFs.
"""
import sys, os, json, subprocess, zipfile, tempfile, shutil
import numpy as np, rasterio, geopandas as gpd, pandas as pd
from rasterio.merge import merge
from rasterio.warp import reproject, Resampling, calculate_default_transform, transform_bounds
from rasterio.transform import Affine
from rasterio.features import geometry_mask, rasterize
from scipy import ndimage as nd
from numba import njit
from PIL import Image
import heapq

SRC = sys.argv[1]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'layers'); OLD = os.path.join(ROOT, 'data', 'vectors')
os.makedirs(OUT, exist_ok=True)
G = os.path.join(SRC, 'GIS layer for paper'); UTM = 'EPSG:32644'
o = lambda *a: os.path.join(OUT, *a)

# ------------------------------------------------------------------ grids
R = rasterio.open(os.path.join(SRC, 'Flood Drive Data/ML_ready_TIFs/04_stacks/Predictors_RF_XGB.tif'))
NAMES = ['Elevation', 'Slope', 'Northness', 'Eastness', 'PlanCurvature', 'ProfileCurvature', 'TPI', 'TWI', 'HAND',
         'DistRiver', 'DrainageDensity', 'DistRoad', 'BuildingCover', 'NDVI', 'NDBI', 'MNDWI']
S = {n: R.read(i + 1) for i, n in enumerate(NAMES)}
T = R.transform; d = T.a; h0, w0 = R.shape
CITY0 = S['Elevation'] > -9000
aoi = gpd.read_file(os.path.join(OLD, 'dehradun_aoi.geojson')).to_crs(UTM)[['geometry']]
city = aoi.union_all()
print('city km2', city.area / 1e6, 'cells', CITY0.sum())

# ------------------------------------------------------------------ vectors
def save(gdf, name, simp=0, prec=6):
    gdf = gdf.copy()
    if simp: gdf['geometry'] = gdf.simplify(simp)
    gdf = gdf[~gdf.is_empty].to_crs(4326)
    p = o(name + '.geojson')
    if os.path.exists(p): os.remove(p)
    gdf.to_file(p, driver='GeoJSON', COORDINATE_PRECISION=prec, RFC7946='YES')
    print(name, len(gdf), os.path.getsize(p) // 1024, 'KB')

old = lambda n: gpd.read_file(os.path.join(OLD, n + '.geojson')).to_crs(UTM)
aoi['name'] = 'City outline (60 wards)'; save(aoi, 'city', 3)
mask = gpd.GeoSeries([city.buffer(30000).envelope.difference(city)], crs=UTM)
save(gpd.GeoDataFrame({'k': [1]}, geometry=mask), 'outside', 3)

st = gpd.read_file(os.path.join(G, 'Streamsfinal.shp')); st['order'] = st.grid_code.astype(int)
st = gpd.clip(st[['order', 'geometry']], city); st = st[st.order >= 3].dissolve('order').reset_index()
save(st, 'streams', 4, 5)
w = old('ward_population')[['ward_no', 'ward_name', 'geometry']]
w['geometry'] = w.buffer(0); WARDS = w.copy()
w = gpd.clip(w, city); w['geometry'] = w.geometry.apply(lambda g: g if g.geom_type.endswith('Polygon') else g.buffer(0))
save(w[w.area > 1000], 'wards', 6, 5)
rd = gpd.read_file(os.path.join(G, 'Road network.shp')).to_crs(UTM); save(gpd.clip(rd[['geometry']], city), 'main_roads', 2)
ln = gpd.read_file(os.path.join(G, 'Lineaments.shp')).to_crs(UTM); save(gpd.clip(ln[['Type', 'geometry']], city), 'lineaments')
dr = old('stw_drain'); save(gpd.clip(dr[['stw_name', 'geometry']], city), 'drains', 1)
def pts(n, cols, out):
    x = old(n); x = x[x.within(city)][list(cols) + ['geometry']].rename(columns=cols); save(x, out); return x
pts('scada_tubewell', {'location_of_source': 'name', 'rated_discharge_litter_per_minute': 'lpm'}, 'tubewells')
pts('city_bus_stop', {'bus_stop_name': 'name'}, 'bus_stops')
pts('environmental_sensor', {'junction_name': 'name'}, 'sensors')
pts('swm_container', {'location': 'name', 'no_of_bins': 'bins'}, 'waste_bins')
pts('fire_station', {'fire_station_name': 'name'}, 'fire_station')

FQ = rasterio.open(os.path.join(G, 'Flood Layers/Frequency_8_events.tif')); fq = FQ.read(1)
tmp = tempfile.mkdtemp()
zipfile.ZipFile(os.path.join(G, 'Flood Layers/Dehradun_Waterlogging_Frequency.zip')).extractall(tmp)
Z = os.path.join(tmp, 'Dehradun_Waterlogging_Frequency')
rp = pd.read_csv(Z + '/Reported_places.csv', encoding='utf-8-sig')
rp = gpd.GeoDataFrame(rp, geometry=gpd.points_from_xy(rp.lon, rp.lat), crs=4326).to_crs(UTM)
rp = rp.rename(columns={'place': 'name', 'dated_rain_events': 'reports', 'rain_event_dates': 'dates', 'evidence_grade': 'grade'})
rp['dates'] = rp.dates.fillna('')
save(rp[['name', 'reports', 'dates', 'grade', 'geometry']], 'reported_places')

b = gpd.read_file(os.path.join(G, 'Building V3/Building_FootprintV3.shp'), columns=['area_in_me'])
b['geometry'] = b.geometry.make_valid(); c = b.centroid
inside = c.within(city); print('buildings', len(b), 'inside city', inside.sum())
b = b[inside]; c = c[inside]

def at(a, x, y, tr=T):
    j = int((x - tr.c) / tr.a); i = int((y - tr.f) / tr.e)
    return a[i, j] if 0 <= i < a.shape[0] and 0 <= j < a.shape[1] else None
ar = gpd.read_file(Z + '/Areas_shapefile/Ranked_waterlogging_areas.shp')
csv = pd.read_csv(Z + '/Ranked_waterlogging_areas.csv', encoding='utf-8-sig'); print(list(csv.columns))
rows = []
for k, r in ar.iterrows():
    m = geometry_mask([r.geometry], (h0, w0), T, invert=True, all_touched=True) & CITY0
    dist = rp.distance(r.geometry); near = dist.idxmin(); wd = WARDS[WARDS.intersects(r.geometry)]
    wd = wd.assign(a=wd.intersection(r.geometry).area).sort_values('a', ascending=False)
    rows.append(dict(rank=None if pd.isna(r['rank']) else int(r['rank']), name=r['area'],
        group='built' if 'built' in r.grp else 'river' if 'river' in r.grp else 'open' if 'open' in r.grp else 'dropped',
        events=int(r.ev_of_8), note=None if pd.isna(r.note) or r.note is None else str(r.note),
        ha=round(r.geometry.area / 1e4, 1), buildings=int(c.within(r.geometry).sum()),
        above_stream=round(float(np.median(S['HAND'][m])), 1), slope=round(float(np.median(S['Slope'][m])), 1),
        built=round(float(S['BuildingCover'][m].mean() * 100)), reported=rp.name[near], reported_m=int(round(dist[near], -1)),
        wards=', '.join(f'{x.ward_no} {x.ward_name}' for x in wd.head(2).itertuples()),
        lon=round(gpd.GeoSeries([r.geometry.representative_point()], crs=UTM).to_crs(4326).iloc[0].x, 6),
        lat=round(gpd.GeoSeries([r.geometry.representative_point()], crs=UTM).to_crs(4326).iloc[0].y, 6)))
ag = gpd.GeoDataFrame(rows, geometry=ar.geometry.values, crs=ar.crs); save(ag, 'areas', 2)
print(ag.drop(columns='geometry').to_string())

sl = old('slum_locations'); sl = sl[sl.within(city)]; rows = []
R100 = ag[ag.group != 'dropped']
for r in sl.itertuples():
    p = r.geometry; j = int((p.x - T.c) / d); i = int((p.y - T.f) / T.e)
    f = fq[max(0, int((p.y - FQ.transform.f) / FQ.transform.e) - 10):, max(0, int((p.x - FQ.transform.c) / 10) - 10):][:21, :21]; f = f[f < 255]
    dd = R100.distance(p); n = dd.idxmin()
    rows.append(dict(name=r.slum_name, above_stream=round(float(S['HAND'][i, j]), 1), to_stream=int(S['DistRiver'][i, j]),
        events=int(f.max()) if f.size else None, near=R100.name[n], near_m=int(round(dd[n], -1))))
sg = gpd.GeoDataFrame(rows, geometry=sl.geometry.values, crs=UTM); save(sg, 'settlements'); print(sg.drop(columns='geometry').to_string())

# ------------------------------------------------------------------ raster pictures (Web Mercator)
def picture(name, arr, tr, valid, breaks, colours, labels, res, **meta):
    """breaks: upper edges; class i is arr < breaks[i]. colour None = transparent."""
    k = np.digitize(arr, breaks[:-1]) + 1 if breaks is not None else arr
    k = np.where(valid, k, 0).astype('u1')
    t3, W3, H3 = calculate_default_transform(UTM, 'EPSG:3857', arr.shape[1], arr.shape[0], *rasterio.transform.array_bounds(*arr.shape, tr), resolution=res)
    q = np.zeros((H3, W3), 'u1')
    reproject(k, q, src_transform=tr, src_crs=UTM, dst_transform=t3, dst_crs='EPSG:3857', resampling=Resampling.nearest)
    im = Image.fromarray(q, 'P'); pal = [0, 0, 0]; al = [0]
    for cc in colours:
        pal += [int(cc[i:i + 2], 16) for i in (1, 3, 5)] if cc else [0, 0, 0]; al.append(255 if cc else 0)
    im.putpalette(pal); im.save(o(name + '.png'), transparency=bytes(al), optimize=True)
    bb = transform_bounds('EPSG:3857', 4326, *rasterio.transform.array_bounds(H3, W3, t3))
    km = [round(float((k == i + 1).sum() * abs(tr.a * tr.e) / 1e6), 2) for i in range(len(colours))]
    print(name, os.path.getsize(o(name + '.png')) // 1024, 'KB', dict(zip(labels, km)))
    return dict(file=name + '.png', bounds=[round(x, 7) for x in bb], classes=[dict(c=c_, label=l, km2=a) for c_, l, a in zip(colours, labels, km)], **meta)
P = {}
P['frequency'] = picture('frequency', fq, FQ.transform, fq < 255, [1, 3, 4, 6, 99], [None, '#ffe29a', '#fdae4b', '#e0600f', '#8a1c06'],
    ['No signal', '1 to 2', '3', '4 to 5', '6 to 8'], 10)
P['height'] = picture('height', S['HAND'], T, CITY0, [1, 3, 6, 12, 9e9], ['#08306b', '#2f78b7', '#7fb8da', '#c6dcec', '#eef3f7'],
    ['Less than 1 m', '1 to 3 m', '3 to 6 m', '6 to 12 m', 'More than 12 m'], 15)
P['gather'] = picture('gather', S['TWI'], T, CITY0, list(np.round(np.percentile(S['TWI'][CITY0], [20, 40, 60, 80]), 1)) + [9e9],
    ['#eaf4f1', '#bfe0d8', '#7fc1b5', '#378f86', '#0a5550'], ['Lowest 20%', '20 to 40%', '40 to 60%', '60 to 80%', 'Highest 20%'], 15)
P['elevation'] = picture('elevation', S['Elevation'], T, CITY0, [620, 660, 720, 800, 9e9], ['#f3eadb', '#dcc49c', '#bb955f', '#8c6335', '#54371a'],
    ['Below 620 m', '620 to 660 m', '660 to 720 m', '720 to 800 m', 'Above 800 m'], 15)
P['slope'] = picture('slope', S['Slope'], T, CITY0, [2, 5, 10, 20, 99], ['#f4eef7', '#d6bfe0', '#ae86c2', '#7d4a9c', '#451a63'],
    ['Under 2°', '2 to 5°', '5 to 10°', '10 to 20°', 'Over 20°'], 15)
P['buildings_share'] = picture('buildings_share', S['BuildingCover'], T, CITY0, [.05, .2, .4, .6, 9], ['#f3f3f3', '#d0d3d8', '#9ba3ae', '#5f6b7a', '#252f3d'],
    ['Under 5%', '5 to 20%', '20 to 40%', '40 to 60%', 'Over 60%'], 15)
LCR = rasterio.open(os.path.join(G, 'LC_class.tif')); lc = LCR.read(1)
cls = [(50, '#b5485d', 'Built-up'), (10, '#2f6b3c', 'Trees'), (20, '#c9a94c', 'Shrubs'), (30, '#b9d77e', 'Grass'), (40, '#f0dc8c', 'Cropland'), (60, '#cfc6b8', 'Bare ground, river bed'), (80, '#2f78b7', 'Water')]
print('land cover codes', np.unique(lc[CITY0], return_counts=True))
kk = np.zeros(lc.shape, 'u1')
for i, (v, _, _) in enumerate(cls): kk[lc == v] = i + 1
P['landcover'] = picture('landcover', kk, LCR.transform, CITY0 & (kk > 0), None, [x[1] for x in cls], [x[2] for x in cls], 15)
json.dump(P, open(o('rasters.json'), 'w'), indent=1)

# ------------------------------------------------------------------ terrain for the flood test
m, mt = merge([os.path.join(G, f) for f in ('n30_e077_1arc_v3.tif', 'n30_e078_1arc_v3.tif')])
PAD = (400, 200, 200, 300); H, W = h0 + PAD[0] + PAD[1], w0 + PAD[2] + PAD[3]
X = Affine(d, 0, T.c - PAD[2] * d, 0, T.e, T.f - PAD[0] * T.e)
z = np.zeros((H, W), 'f4')
reproject(m[0].astype('f4'), z, src_transform=mt, src_crs=4326, dst_transform=X, dst_crs=UTM, resampling=Resampling.bilinear)
sub = np.s_[PAD[0]:PAD[0] + h0, PAD[2]:PAD[2] + w0]
print('SRTM vs December elevation, m: mean', np.abs(z[sub] - S['Elevation'])[CITY0].mean(), 'max', np.abs(z[sub] - S['Elevation'])[CITY0].max())
z[sub] = np.where(CITY0, S['Elevation'], z[sub])       # the December layer rules inside the city
CITY = np.zeros((H, W), bool); CITY[sub] = CITY0
DOM = nd.binary_fill_holes(nd.distance_transform_edt(~CITY) <= 20)   # city plus about 590 m

@njit
def flow(z):
    H, W = z.shape; q = [(0.0, 0, 0)]; q.pop(); par = np.full((H, W), -1, np.int64); done = np.zeros((H, W), np.bool_); f = z.copy()
    for i in range(H):
        for j in range(W):
            if i in (0, H - 1) or j in (0, W - 1): heapq.heappush(q, (z[i, j], i, j)); done[i, j] = True
    while q:
        c, i, j = heapq.heappop(q)
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                y = i + a; x = j + b
                if 0 <= y < H and 0 <= x < W and not done[y, x]:
                    done[y, x] = True; par[y, x] = i * W + j; f[y, x] = max(z[y, x], c + 1e-4); heapq.heappush(q, (f[y, x], y, x))
    dn = np.full(H * W, -1, np.int64)
    for i in range(H):
        for j in range(W):
            if par[i, j] < 0: continue
            best = 0.0; k = par[i, j]
            for a in (-1, 0, 1):
                for b in (-1, 0, 1):
                    y = i + a; x = j + b
                    if (a or b) and 0 <= y < H and 0 <= x < W:
                        s = (f[i, j] - f[y, x]) / np.sqrt(a * a + b * b)
                        if s > best: best = s; k = y * W + x
            dn[i * W + j] = k
    order = np.argsort(-f.ravel())
    acc = np.ones(H * W)
    for n in order:
        if dn[n] >= 0: acc[dn[n]] += acc[n]
    return dn, acc, order
dn, acc, order = flow(z.astype('f8')); cell = d * d / 1e6

# carve a continuous fall along streams draining 0.5 km2 or more, so noise in the DEM does not dam them
@njit
def carve(z, dn, acc, order, W, lim):
    c = z.ravel().copy()
    for n in order:
        k = dn[n]
        if k < 0 or acc[n] < lim: continue
        if c[k] > c[n]: c[k] = c[n]
        i, j, y, x = n // W, n % W, k // W, k % W
        if i != y and j != x:                       # diagonal step: open the lower of the two side cells
            p, q = i * W + x, y * W + j
            s = p if c[p] < c[q] else q
            if c[s] > c[n]: c[s] = c[n]
    return c
zc = carve(z.astype('f8'), dn, acc, order, W, .5 / cell).reshape(H, W)
print('carved cells', (zc < z - .01)[DOM].sum(), 'median cut m', np.median((z - zc)[DOM & (zc < z - .01)]))
# then fill the pits that remain: in SRTM they are mostly noise and would show up as false ponds
@njit
def fill4(z, eps):                                 # 4 neighbours, as water in the solver only crosses cell sides
    H, W = z.shape; q = [(0.0, 0, 0)]; q.pop(); done = np.zeros((H, W), np.bool_); f = z.copy()
    for i in range(H):
        for j in range(W):
            if i in (0, H - 1) or j in (0, W - 1): heapq.heappush(q, (z[i, j], i, j)); done[i, j] = True
    while q:
        c, i, j = heapq.heappop(q)
        for a, b in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            y = i + a; x = j + b
            if 0 <= y < H and 0 <= x < W and not done[y, x]:
                done[y, x] = True; f[y, x] = max(z[y, x], c + eps); heapq.heappush(q, (f[y, x], y, x))
    return f
before = zc; zc = fill4(zc, .03)                   # 3 cm fall per cell across filled ground
print('filled cells', (zc > before + .02)[DOM].mean(), 'median fill m', np.median((zc - before)[DOM & (zc > before + .02)]), 'max', (zc - before)[DOM].max())
stream = (acc.reshape(H, W) * cell >= .5)

# rivers entering: land outside the domain that drains in, and whose path reaches the city
@njit
def inflow(dn, M, order):
    a = np.ones(dn.size); inl = np.zeros(dn.size)
    for n in order:
        k = dn[n]
        if k < 0: continue
        if M[k] and not M[n]: inl[k] += a[n]
        elif M[k] == M[n]: a[k] += a[n]
    return inl
inl = inflow(dn, DOM.ravel(), order) * cell
ys, xs = np.where(DOM); r0, r1, c0, c1 = ys.min() - 1, ys.max() + 2, xs.min() - 1, xs.max() + 2
ref = {n: gpd.GeoSeries.from_xy([x], [y], crs=4326).to_crs(UTM).iloc[0] for n, x, y in [('Rispana', 78.057023, 30.295023)]}
inlets = []
for n in np.argsort(-inl):
    if inl[n] < .1: break
    p = []; k = n
    while k >= 0 and len(p) < 6000: p.append(k); k = dn[k]
    p = np.array(p)
    if CITY.ravel()[p].sum() < 10: continue
    px, py = X.c + (p % W + .5) * d, X.f + (p // W + .5) * X.e
    g_ = gpd.GeoSeries.from_xy([X.c + (n % W + .5) * d], [X.f + (n // W + .5) * X.e], crs=UTM).to_crs(4326).iloc[0]
    nm = 'Rispana' if np.hypot(px - ref['Rispana'].x, py - ref['Rispana'].y).min() < 100 and inl[n] > 5 else ''
    inlets.append(dict(r=int(n // W - r0), c=int(n % W - c0), km2=round(float(inl[n]), 2), name=nm, lon=round(g_.x, 5), lat=round(g_.y, 5)))
print('inlets', len(inlets), 'km2', sum(i['km2'] for i in inlets), inlets[:8])

win = np.s_[r0:r1, c0:c1]; Zw, D_, C_ = zc[win], DOM[win], CITY[win]; hh, ww = Zw.shape
XF = Affine(d, 0, X.c + c0 * d, 0, X.e, X.f + r0 * X.e)
N = {10: .10, 20: .06, 30: .04, 40: .045, 50: .08, 60: .03, 80: .035}
lcw = np.zeros((H, W)); lcw[sub] = np.where(CITY0, lc, 0); lcw = lcw[win]
nn = np.full((hh, ww), .06)
for k_, v in N.items(): nn[lcw == k_] = v
nn[stream[win]] = .04
bi = ((c.y.values - XF.f) / XF.e).astype(int); bj = ((c.x.values - XF.c) / d).astype(int); cnt = np.zeros((hh, ww), int); np.add.at(cnt, (bi, bj), 1)
np.where(D_, np.round((Zw - 500) * 50), 65535).astype('<u2').tofile(o('sim_terrain.bin'))      # 2 cm steps above 500 m
np.stack([np.where(D_, np.round(nn * 1000), 0), np.minimum(cnt, 255), C_ * 1 + stream[win] * 2]).astype('u1').tofile(o('sim_cells.bin'))
corners = gpd.GeoSeries.from_xy([XF.c, XF.c + ww * d, XF.c + ww * d, XF.c], [XF.f, XF.f, XF.f + hh * XF.e, XF.f + hh * XF.e], crs=UTM).to_crs(4326)
ext = gpd.GeoSeries.from_xy([XF.c], [XF.f], crs=UTM)
json.dump(dict(rows=hh, cols=ww, cell=d, x0=XF.c, y0=XF.f, corners=[[round(p.x, 7), round(p.y, 7)] for p in corners], inlets=inlets, manning={str(k): v for k, v in N.items()},
               city_cells=int(C_.sum()), buildings=int(cnt[C_].sum())), open(o('sim.json'), 'w'))
print('sim grid', hh, ww, 'cells', D_.sum(), 'cnt max', cnt.max(), 'z', Zw[D_].min(), Zw[D_].max())

# ------------------------------------------------------------------ HEC-RAS starter pack
hp = os.path.join(tmp, 'hec'); os.makedirs(hp)
def tif(n, a, dt, nod):
    with rasterio.open(os.path.join(hp, n), 'w', driver='GTiff', height=hh, width=ww, count=1, dtype=dt, crs=UTM, transform=XF, nodata=nod, compress='deflate') as f: f.write(a.astype(dt), 1)
tif('terrain_original.tif', np.where(D_, z[win], -9999), 'float32', -9999); tif('terrain_prepared.tif', np.where(D_, Zw, -9999), 'float32', -9999)
tif('landcover_worldcover.tif', np.where(lcw > 0, lcw, 0), 'uint8', 0)
from rasterio.features import shapes
from shapely.geometry import shape
per = gpd.GeoDataFrame({'name': ['Dehradun2D']}, geometry=[max((shape(s) for s, v in shapes(D_.astype('u1'), D_, transform=XF)), key=lambda q: q.area).simplify(40)], crs=UTM); per.to_file(hp + '/perimeter_2D_area.shp')
gpd.GeoDataFrame([{k: i[k] for k in ('name', 'km2')} for i in inlets], geometry=gpd.points_from_xy([XF.c + (i['c'] + .5) * d for i in inlets], [XF.f + (i['r'] + .5) * XF.e for i in inlets]), crs=UTM).to_file(hp + '/river_inflow_points.shp')
aoi.to_file(hp + '/city_outline_60_wards.shp')
pd.DataFrame([(k, dict((v, l) for v, _, l in cls)[k], v) for k, v in N.items()], columns=['code', 'land cover', 'mannings_n']).to_csv(hp + '/mannings_n.csv', index=False)
# rain and river flow every 15 minutes for each storm, the same as the dashboard's flood test (70% runoff, 1 hour delay)
def storm_rate(t, mm, hrs): D_s = hrs * 3600; p_ = .4 * D_s; top = 2 * mm / hrs; return 0 if t < 0 or t > D_s else top * t / p_ if t < p_ else top * (D_s - t) / (D_s - p_)
big_in = [i for i in inlets if i['km2'] >= .5]; os.makedirs(hp + '/storms')
for nm, mm in (('once_in_2_years_138mm', 138), ('once_in_10_years_191mm', 191), ('once_in_25_years_218mm', 218), ('11_august_2025_121mm', 121)):
    st_, rec, cum = 0., [], 0.
    for sec in range(0, 15 * 3600 + 1, 60):
        if sec % 900 == 0: rec.append([sec / 3600, round(cum, 3), round(cum * .7, 3)] + [round(st_ / 3600 * i['km2'] * 1e3, 3) for i in big_in]); cum = 0.
        r_ = storm_rate(sec + 30, mm, 12) / 60; cum += r_; st_ += r_ * .7 - st_ * 60 / 3600
    pd.DataFrame(rec, columns=['hours', 'rain_mm_in_last_15_min', 'rain_that_runs_off_mm_in_last_15_min'] + [f"inflow_{k_ + 1}_m3s" for k_ in range(len(big_in))]).to_csv(f'{hp}/storms/{nm}.csv', index=False)
gpd.GeoDataFrame([dict(inflow=k_ + 1, name=i['name'], km2=i['km2']) for k_, i in enumerate(big_in)], geometry=gpd.points_from_xy([XF.c + (i['c'] + .5) * d for i in big_in], [XF.f + (i['r'] + .5) * XF.e for i in big_in]), crs=UTM).to_file(hp + '/river_inflow_points.shp')
print('inflow points in HEC-RAS pack', len(big_in), sum(i['km2'] for i in big_in), 'of', sum(i['km2'] for i in inlets), 'km2')
shutil.copy(os.path.join(ROOT, 'tools', 'hecras_readme.txt'), hp + '/README.txt')
for n in os.listdir(os.path.join(ROOT, 'tools', 'hecras')): shutil.copy(os.path.join(ROOT, 'tools', 'hecras', n), hp)  # boundary lines, extended terrain, flow file
with zipfile.ZipFile(o('dehradun_hecras_inputs.zip'), 'w', zipfile.ZIP_DEFLATED) as f:
    for r_, _, fs_ in sorted(os.walk(hp)):
        for n in sorted(fs_): f.write(os.path.join(r_, n), os.path.join('dehradun_hecras_inputs', os.path.relpath(os.path.join(r_, n), hp)))

# ------------------------------------------------------------------ 3D buildings (vector tiles) and terrain tiles
bb_ = b[['geometry']].copy(); bb_['c'] = bi * ww + bj; bb_['m2'] = b.area_in_me.round().astype(int)
bb_.to_crs(4326).to_file(tmp + '/b.geojsonl', driver='GeoJSONSeq', COORDINATE_PRECISION=7)
subprocess.run(['tippecanoe', '-q', '-f', '-o', o('buildings.pmtiles'), '-l', 'buildings', '-Z13', '-z15', '--generate-ids', '--no-feature-limit', '--no-tile-size-limit', '--no-tiny-polygon-reduction', tmp + '/b.geojsonl'], check=True)
print('buildings', os.path.getsize(o('buildings.pmtiles')) // 1024, 'KB')
import math
n_t = 0
for zoom in range(9, 13):
    n = 2 ** zoom; tx = lambda lon: int((lon + 180) / 360 * n); ty = lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    for x in range(tx(77.86), tx(78.24) + 1):
        for y in range(ty(30.53), ty(30.17) + 1):
            s = 2 * math.pi * 6378137 / n; tt = Affine(s / 256, 0, x * s - math.pi * 6378137, 0, -s / 256, math.pi * 6378137 - y * s)
            a = np.full((256, 256), 0, 'f4'); reproject(m[0].astype('f4'), a, src_transform=mt, src_crs=4326, dst_transform=tt, dst_crs=3857, resampling=Resampling.bilinear)
            v = a + 32768; rgb = np.stack([v // 256, v % 256, np.zeros_like(v)], -1).astype('u1')
            os.makedirs(o('terrain', str(zoom), str(x)), exist_ok=True); Image.fromarray(rgb).save(o('terrain', str(zoom), str(x), f'{y}.png'), optimize=True); n_t += 1
print('terrain tiles', n_t)
shutil.rmtree(tmp)

# ================================================================== water management (needs a second argument: the folder made by open_data.py)
if len(sys.argv) > 2:
    import pyarrow.parquet as pq
    from shapely import from_wkb
    SRCD = os.path.join(ROOT, 'tools', 'source')
    def ov(kind):
        x = pq.read_table(os.path.join(sys.argv[2], kind + '.parquet')).to_pandas(); x['geometry'] = from_wkb(x.geometry)
        x = gpd.GeoDataFrame(x, crs=4326).to_crs(UTM); x['name'] = [n.get('primary') if isinstance(n, dict) else None for n in x['names']]; return x
    cen = lambda g_: at(S['HAND'], g_.x, g_.y)
    RUN, STORM, ROOF, DIG = .7, 138, .8, .3         # runoff share and storm as in the flood test; roof coefficient; hollow depth in m
    rain = pd.read_csv(o('chirps_daily_city.csv')); rain['y'] = rain.date.str[:4]; monsoon = float(rain.groupby('y').mm.sum().mean())

    # roofs, by present-day ward
    j = gpd.sjoin(gpd.GeoDataFrame({'m2': b.area_in_me.values}, geometry=c.values, crs=UTM), WARDS[['ward_no', 'ward_name', 'geometry']], how='left', predicate='within')
    j = j[~j.index.duplicated()]; wv = gpd.clip(WARDS, city); wv = wv[wv.area > 1000]
    roofs = [dict(ward=int(r.ward_no), name=r.ward_name, buildings=int((j.ward_no == r.ward_no).sum()), roof_ha=round(float(j.m2[j.ward_no == r.ward_no].sum()) / 1e4, 1),
        lon=round(q.x, 5), lat=round(q.y, 5)) for r, q in zip(wv.itertuples(), wv.representative_point().to_crs(4326))]
    json.dump(dict(monsoon_mm=round(monsoon), coefficient=ROOF, roof_ha=round(float(j.m2.sum()) / 1e4, 1), buildings=len(j), wards=sorted(roofs, key=lambda x: -x['roof_ha'])), open(o('roofs.json'), 'w'), indent=1)
    print('monsoon mm', monsoon, 'roof ha', j.m2.sum() / 1e4, 'million m3', j.m2.sum() * monsoon / 1000 * ROOF / 1e6)

    # open ground that could take rain in: a simple rule, not a groundwater model
    bc, sp, lcx = S['BuildingCover'], S['Slope'], lc
    bed = (S['HAND'] < 1) & (S['DistRiver'] < 30) | (lcx == 80)
    k = np.full(lcx.shape, 4, 'u1'); k[(bc >= .3) | (lcx == 50)] = 3; k[(k == 4) & (sp <= 6)] = 2; k[(k == 2) & (bc < .1) & (sp <= 3)] = 1; k[bed] = 5
    P['recharge'] = picture('recharge', k, T, CITY0, None, ['#12805c', '#8fcf9f', '#d9d4e6', '#b08a5e', '#2f78d0'],
        ['Open, slope up to 3°', 'Open or partly built, slope up to 6°', 'Built-up', 'Open, slope over 6°', 'River strip'], 15)
    json.dump(P, open(o('rasters.json'), 'w'), indent=1)

    # parks and grounds
    lu = ov('land_use'); lu = lu[lu.intersects(city)]
    KIND = dict(park='Park', garden='Garden', recreation_ground='Recreation ground', playground='Playground', pitch='Sports ground', stadium='Stadium', track='Sports track', golf_course='Golf course', grass='Open grass')
    pk = lu[lu['class'].isin(list(KIND)) & lu.geom_type.str.contains('Polygon')].copy(); pk['geometry'] = pk.buffer(0).intersection(city); pk['a'] = pk.area
    pk = pk[pk.a >= 1000].sort_values('a', ascending=False); keep = []
    for x in pk.itertuples():
        if not any(x.geometry.intersection(y.geometry).area > .5 * x.a for y in keep): keep.append(x)
    own = {'school': 'a school', 'college': 'a college', 'university': 'a university', 'military': 'the military', 'hospital': 'a hospital'}
    held = lu[lu['class'].isin(list(own))]; up = acc.reshape(H, W) * cell; rows = []
    for x in keep:
        m_ = geometry_mask([x.geometry.buffer(15)], (H, W), X, invert=True, all_touched=True); q = x.geometry.representative_point()
        v = up[m_]; big = v.max() >= .5; hill = float(v[v < .5].max()) if (v < .5).any() else 0; hill = max(hill, x.a / 1e6)
        r_ = held[held.contains(q)]; ho = own[r_['class'].iloc[0]] if len(r_) else None; dd = R100.distance(x.geometry); n = dd.idxmin(); wd = WARDS[WARDS.contains(q)]
        qq = gpd.GeoSeries([q], crs=UTM).to_crs(4326).iloc[0]; ward = f'{wd.ward_no.iloc[0]} {wd.ward_name.iloc[0]}' if len(wd) else ''
        rows.append(dict(name=x.name if isinstance(x.name, str) else None, kind=KIND[pk.loc[x.Index, 'class']], ha=round(x.a / 1e4, 2), holder=ho, uphill_ha=round(hill * 100, 1), by_stream=bool(big),
            above_stream=round(float(cen(q) if cen(q) is not None else 0), 1), slope=round(float(at(S['Slope'], q.x, q.y)), 1), hold=int(round(x.a * DIG, -1)), arrives=int(round(hill * 1e6 * STORM / 1000 * RUN, -1)),
            near=R100.name[n], near_m=int(round(dd[n], -1)), ward=ward, lon=round(qq.x, 6), lat=round(qq.y, 6)))
    pg = gpd.GeoDataFrame(rows, geometry=[x.geometry for x in keep], crs=UTM); pg['score'] = np.minimum(pg.hold, pg.arrives)
    pg['holder'] = [h_ if isinstance(h_, str) else '' for h_ in pg.holder]; pg['name'] = [n if isinstance(n, str) else f'{k_}, ward {w_}' if w_ else k_ for n, k_, w_ in zip(pg.name, pg.kind, pg.ward)]
    pg = pg[~pg.name.str.contains('pool', case=False)].sort_values('score', ascending=False).drop(columns='score'); pg['name'] = [f'{n}, ward {w_}' if n in ('Park', 'Playground') and w_ else n for n, w_ in zip(pg.name, pg.ward)]; pg['name'] = [f'{n} ({k_ + 1})' if t_ > 1 else n for n, k_, t_ in zip(pg.name, pg.groupby('name').cumcount(), pg.groupby('name').name.transform('size'))]; save(pg, 'parks', 1); print(len(pg), pg.ha.sum(), pg.drop(columns='geometry').head(25).to_string())

    # overhead tanks
    wt = ov('infrastructure'); wt = wt[wt['class'].isin(['water_tower', 'storage_tank']) & wt.within(city)].copy(); wt['geometry'] = wt.centroid
    wt['name'] = [n if isinstance(n, str) else 'Water tank' for n in wt.name]; save(wt[['name', 'class', 'geometry']], 'water_tanks')

    # slum settlements: named places kept, and the 2007 city map added
    MP = {'Rispana Nagar Malin Basti': 85, 'Deepnagar Malin Basti': 29, 'Khurbura Riverbank Slum': 67, 'Gandhi Gram Malin Basti': 36, 'Brahmpuri Slum Cluster': 16, 'Chukkuwala Malin Basti': 27, 'Lakhi Bagh Railway Slum': 51,
          'Chander Nagar Malin Basti': 21, 'Kanwali Road Malin Basti': 46, 'Lohia Nagar Slum Pocket': 53, 'Bhagat Singh Colony Malin Basti': 14}   # number in the list of 118 slums, Master Plan 2041 Part 1, PDF page 78
    po = gpd.read_file(os.path.join(SRCD, 'slum_pockets_2007.geojson')).to_crs(UTM); po = po[po.within(city)].reset_index(drop=True)
    sg['mp'] = sg.name.map(MP); dn_ = [po.distance(x).min() for x in sg.geometry]; sg['pocket_m'] = [int(round(x, -1)) for x in dn_]; sg['source'] = 'site'
    po = po[[sg.distance(x).min() > 150 for x in po.geometry]]; wd = gpd.sjoin(po, WARDS[['ward_no', 'ward_name', 'geometry']], how='left', predicate='within'); wd = wd[~wd.index.duplicated()]
    rows = []; cnt = {}
    for r in wd.itertuples():
        p = r.geometry; j_ = int((p.x - T.c) / d); i_ = int((p.y - T.f) / T.e); f = fq[max(0, int((p.y - FQ.transform.f) / FQ.transform.e) - 10):, max(0, int((p.x - FQ.transform.c) / 10) - 10):][:21, :21]; f = f[f < 255]
        dd = R100.distance(p); n = dd.idxmin(); w_ = r.ward_name if isinstance(r.ward_name, str) else 'edge of the city'; cnt[w_] = cnt.get(w_, 0) + 1
        rows.append(dict(name=f'{w_}, pocket {cnt[w_]}', above_stream=round(float(S['HAND'][i_, j_]), 1), to_stream=int(S['DistRiver'][i_, j_]), events=int(f.max()) if f.size else None, near=R100.name[n], near_m=int(round(dd[n], -1)), source='cdp'))
    al = pd.concat([sg, gpd.GeoDataFrame(rows, geometry=wd.geometry.values, crs=UTM)], ignore_index=True); al['mp'] = al.mp.astype('Int64'); al['pocket_m'] = al.pocket_m.astype('Int64')
    save(al, 'settlements'); print(al.source.value_counts().to_dict(), sg[['name', 'mp', 'pocket_m']].to_string())
