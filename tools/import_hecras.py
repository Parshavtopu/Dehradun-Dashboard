"""Put a HEC-RAS result on the dashboard.

    python tools/import_hecras.py "Depth (Max).tif" "Once in 2 years, 138 mm, HEC-RAS 6.6"

Give a third word to add another storm: hecras10 (10-year) or hecras25 (25-year). Without it the 2-year map is replaced.
Takes the depth raster (metres) exported from RAS Mapper and adds it to layers/ as a map colour called
"HEC-RAS flood depth". Needs: rasterio numpy pillow.
"""
import sys, os, json
import numpy as np, rasterio
from rasterio.warp import calculate_default_transform, reproject, Resampling, transform, transform_bounds, transform_geom
from rasterio.features import geometry_mask
from PIL import Image
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'layers')
BREAKS = [.15, .5, 1, 2, 3.5]; COL = ['#7ec8ff', '#4096ff', '#245cf5', '#3828d6', '#6816be']
KEY = sys.argv[3] if len(sys.argv) > 3 else 'hecras'
if KEY not in ('hecras', 'hecras10', 'hecras25'): sys.exit('The third word must be hecras, hecras10 or hecras25.')
LABEL = ['15 to 50 cm', '50 cm to 1 m', '1 to 2 m', '2 to 3.5 m', 'Over 3.5 m']
with rasterio.open(sys.argv[1]) as r:
    if r.crs is None: sys.exit('This file has no projection. Set EPSG:32644 in RAS Mapper and export again.')
    city = [transform_geom('EPSG:4326', r.crs, f['geometry']) for f in json.load(open(os.path.join(OUT, 'city.geojson')))['features']]
    depth = np.where(geometry_mask(city, r.shape, r.transform, invert=True), r.read(1, masked=True).filled(np.nan), np.nan).astype('f4')      # the city only
    t, w, h = calculate_default_transform(r.crs, 'EPSG:3857', r.width, r.height, *r.bounds, resolution=max(10, abs(r.transform.a)))
    d = np.full((h, w), np.nan, 'f4')
    reproject(depth, d, src_transform=r.transform, src_crs=r.crs, src_nodata=np.nan, dst_transform=t, dst_crs='EPSG:3857', dst_nodata=np.nan, resampling=Resampling.nearest)
if np.nanmax(d) > 60: sys.exit('Depths over 60 m found. This looks like a water level raster. Export Depth, not WSE.')
k = np.where(np.isnan(d), 0, np.digitize(np.nan_to_num(d), BREAKS)).astype('u1')
# the picture: rounded edges and blended depths from each cell and its 8 neighbours. The areas below come from the cells themselves.
with rasterio.open(sys.argv[1]) as r:
    z = np.maximum(np.nan_to_num(depth), 0)
    step = abs(r.transform.a) / 4; t2, w2, h2 = calculate_default_transform(r.crs, 'EPSG:3857', r.width, r.height, *r.bounds, resolution=step)
    X, Y = np.meshgrid(t2.c + (np.arange(w2) + .5) * t2.a, t2.f + (np.arange(h2) + .5) * t2.e); X, Y = (np.asarray(v).reshape(h2, w2) for v in transform('EPSG:3857', r.crs, X.ravel(), Y.ravel()))
    q, p = (Y - r.transform.f) / r.transform.e, (X - r.transform.c) / r.transform.a
z = np.pad(z, 2); wet = np.clip((z - .1) / .1, 0, 1); i, j = np.floor(q).astype(int), np.floor(p).astype(int); kern = lambda f: (.5 * (.5 - f) ** 2, .75 - f ** 2, .5 * (.5 + f) ** 2)
ky, kx = kern(q - i - .5), kern(p - j - .5); i = np.clip(i + 2, 1, z.shape[0] - 2); j = np.clip(j + 2, 1, z.shape[1] - 2); ws = np.zeros(q.shape); hs = np.zeros(q.shape)
for a in range(3):
    for c in range(3): g = wet[i + a - 1, j + c - 1] * ky[a] * kx[c]; ws += g; hs += g * z[i + a - 1, j + c - 1]
deep = hs / np.maximum(ws, 1e-6); shade = np.clip((np.interp(deep, [.325, .75, 1.5, 2.75, 4.25], range(5)) * 12).round(), 0, 48).astype(int); alpha = np.clip(np.ceil((ws - .24) / .2 * 5), 0, 5).astype(int)
rgb = np.array([[int(c[n:n + 2], 16) for n in (1, 3, 5)] for c in COL]); pal = [0, 0, 0]; clear = [0]
for al in range(1, 6):
    for sh in range(49): pal += [int(round(np.interp(sh / 12, range(5), rgb[:, n]))) for n in range(3)]; clear.append(51 * al)
im = Image.fromarray(np.where(alpha > 0, 1 + (alpha - 1) * 49 + shade, 0).astype('u1'), 'P'); im.putpalette(pal); im.save(os.path.join(OUT, KEY + '.png'), transparency=bytes(clear), optimize=True)
b = transform_bounds('EPSG:3857', 4326, *rasterio.transform.array_bounds(h, w, t)); cell = abs(t.a * t.e) * np.cos(np.radians((b[1] + b[3]) / 2)) ** 2 / 1e6
b2 = transform_bounds('EPSG:3857', 4326, *rasterio.transform.array_bounds(h2, w2, t2)); p = os.path.join(OUT, 'rasters.json'); R = json.load(open(p))
R[KEY] = dict(file=KEY + '.png', bounds=[round(x, 7) for x in b2], note=sys.argv[2] if len(sys.argv) > 2 else '', classes=[dict(c=c, label=l, km2=round(float((k == i + 1).sum() * cell), 2)) for i, (c, l) in enumerate(zip(COL, LABEL))])
json.dump(R, open(p, 'w'), indent=1); print('Added. Area by depth, km2:', {c['label']: c['km2'] for c in R[KEY]['classes']})
import subprocess; subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'stamp.py')], check=True)      # so browsers fetch the new map
