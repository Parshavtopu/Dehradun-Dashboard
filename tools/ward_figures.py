"""Figures of each ward for the printed summary (ward.html), written to layers/ward_figures.json.

    python tools/ward_figures.py <folder with the three HEC-RAS "Depth (Max)" rasters>

Flood: ward area, in km2, where the largest average cell depth is at least 0.15, 0.5 and 1 m. Counted on 5 m squares, so that a
30 m cell cut by a ward border is shared between the wards. River and stream beds are included.
Low ground: ward area less than 3 m above the nearest stream, from layers/height.png. Wards are cut at the city outline.
Needs: rasterio numpy pillow.
"""
import sys, os, json
import numpy as np, rasterio
from rasterio.features import rasterize
from rasterio.warp import transform_geom, transform_bounds
from rasterio.transform import from_bounds
from PIL import Image
L = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'layers'); src = sys.argv[1]
load = lambda n: json.load(open(os.path.join(L, n), encoding='utf-8'))
W = load('wards.geojson')['features']; no = [f['properties']['ward_no'] for f in W]; assert len(set(no)) == len(no)
city = load('city.geojson')['features'][0]['geometry']; out = {n: {} for n in no}
def count(shape, t, crs, area, classes, name):
    ids = rasterize([(transform_geom('EPSG:4326', crs, f['geometry']), i + 1) for i, f in enumerate(W)], shape, transform=t, dtype='u1')
    ids[rasterize([(transform_geom('EPSG:4326', crs, city), 1)], shape, transform=t, dtype='u1') == 0] = 0
    v = np.array([np.bincount(ids[m], minlength=len(W) + 1) for m in classes]) * area
    for i, n in enumerate(no): out[n][name] = [round(float(x), 3) for x in v[:, i + 1]]
    print(name, 'all wards', v[:, 1:].sum(1).round(2))
for key, f in (('t2', 'T2_max_depth_138mm.tif'), ('t10', 'T10_max_depth_191mm.tif'), ('t25', 'T25_max_depth_218mm.tif')):
    with rasterio.open(os.path.join(src, f)) as r:
        k = max(1, round(abs(r.transform.a) / 5)); d = np.repeat(np.repeat(r.read(1, masked=True).filled(0), k, 0), k, 1); t = r.transform * r.transform.scale(1 / k)
        count(d.shape, t, r.crs, abs(t.a * t.e) / 1e6, [d >= .15, d >= .5, d >= 1], key)
R = load('rasters.json')['height']; im = np.array(Image.open(os.path.join(L, R['file'])).convert('RGBA')).astype(int); low = np.zeros(im.shape[:2], bool)
for c in R['classes'][:2]: low |= (im[..., 3] > 0) & (im[..., :3] == [int(c['c'][n:n + 2], 16) for n in (1, 3, 5)]).all(2)
b = transform_bounds('EPSG:4326', 'EPSG:3857', *R['bounds']); t = from_bounds(*b, im.shape[1], im.shape[0]); area = abs(t.a * t.e) * np.cos(np.radians((R['bounds'][1] + R['bounds'][3]) / 2)) ** 2 / 1e6
count(low.shape, t, 'EPSG:3857', area, [low], 'low'); print('low ground, whole city', R['classes'][0]['km2'] + R['classes'][1]['km2'])
json.dump({'flood': 'HEC-RAS 6.6, largest average cell depth of at least 0.15, 0.5 and 1 m, km2', 'low': 'less than 3 m above the nearest stream, km2', 'wards': out}, open(os.path.join(L, 'ward_figures.json'), 'w'), separators=(',', ':'))
