"""Put a HEC-RAS result on the dashboard.

    python tools/import_hecras.py "Depth (Max).tif" "Once in 2 years, 138 mm, HEC-RAS 6.6"

Give a third word to add another storm: hecras10 (10-year) or hecras25 (25-year). Without it the 2-year map is replaced.
Takes the depth raster (metres) exported from RAS Mapper and adds it to layers/ as a map colour called
"HEC-RAS flood depth". Needs: rasterio numpy pillow.
"""
import sys, os, json
import numpy as np, rasterio
from rasterio.warp import calculate_default_transform, reproject, Resampling, transform_bounds
from PIL import Image
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'layers')
BREAKS = [.15, .5, 1, 2, 3.5]; COL = ['#7ec8ff', '#4096ff', '#245cf5', '#3828d6', '#6816be']
KEY = sys.argv[3] if len(sys.argv) > 3 else 'hecras'
if KEY not in ('hecras', 'hecras10', 'hecras25'): sys.exit('The third word must be hecras, hecras10 or hecras25.')
LABEL = ['15 to 50 cm', '50 cm to 1 m', '1 to 2 m', '2 to 3.5 m', 'Over 3.5 m']
with rasterio.open(sys.argv[1]) as r:
    if r.crs is None: sys.exit('This file has no projection. Set EPSG:32644 in RAS Mapper and export again.')
    t, w, h = calculate_default_transform(r.crs, 'EPSG:3857', r.width, r.height, *r.bounds, resolution=max(10, abs(r.transform.a)))
    d = np.full((h, w), np.nan, 'f4')
    reproject(rasterio.band(r, 1), d, src_nodata=r.nodata, dst_transform=t, dst_crs='EPSG:3857', dst_nodata=np.nan, resampling=Resampling.nearest)
if np.nanmax(d) > 60: sys.exit('Depths over 60 m found. This looks like a water level raster. Export Depth, not WSE.')
k = np.where(np.isnan(d), 0, np.digitize(np.nan_to_num(d), BREAKS)).astype('u1')
im = Image.fromarray(k, 'P'); pal = [0, 0, 0]
for c in COL: pal += [int(c[i:i + 2], 16) for i in (1, 3, 5)]
im.putpalette(pal); im.save(os.path.join(OUT, KEY + '.png'), transparency=bytes([0] + [255] * 5), optimize=True)
b = transform_bounds('EPSG:3857', 4326, *rasterio.transform.array_bounds(h, w, t)); cell = abs(t.a * t.e) * np.cos(np.radians((b[1] + b[3]) / 2)) ** 2 / 1e6
p = os.path.join(OUT, 'rasters.json'); R = json.load(open(p))
R[KEY] = dict(file=KEY + '.png', bounds=[round(x, 7) for x in b], note=sys.argv[2] if len(sys.argv) > 2 else '', classes=[dict(c=c, label=l, km2=round(float((k == i + 1).sum() * cell), 2)) for i, (c, l) in enumerate(zip(COL, LABEL))])
json.dump(R, open(p, 'w'), indent=1); print('Added. Area by depth, km2:', {c['label']: c['km2'] for c in R[KEY]['classes']})
