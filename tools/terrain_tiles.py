"""Ground height tiles for the hill shading and the 3D view, from SRTM 1 arc-second (n30_e077 and n30_e078).

    python tools/terrain_tiles.py FOLDER      (the folder with the two SRTM files; needs rasterio, numpy, Pillow)

Writes layers/terrain/{z}/{x}/{y}.png (terrarium colours, 256 px, zoom 9 to 12) for the box the map can show.
"""
import math, os, sys, numpy as np, rasterio
from rasterio.merge import merge
from rasterio.transform import from_bounds
from rasterio.warp import reproject, Resampling
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/layers/terrain/'
BOX = 77.70, 30.05, 78.40, 30.65; WORLD = 20037508.342789244
g, gt = merge([os.path.join(sys.argv[1], f) for f in ('n30_e077_1arc_v3.tif', 'n30_e078_1arc_v3.tif')]); g = g[0].astype('float32')
col = lambda lon, z: int((lon + 180) / 360 * 2 ** z); row = lambda lat, z: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** z)
def tile(z, x, y):
    s = 2 * WORLD / 2 ** z; out = np.zeros((256, 256), 'float32')      # whole metres
    reproject(g, out, src_transform=gt, src_crs='EPSG:4326', dst_transform=from_bounds(x * s - WORLD, WORLD - (y + 1) * s, (x + 1) * s - WORLD, WORLD - y * s, 256, 256), dst_crs='EPSG:3857', resampling=Resampling.bilinear if z > 11 else Resampling.average)
    v = np.floor(out) + 32768; return np.dstack([v // 256, v % 256, v * 0]).astype('uint8')
if __name__ == '__main__':
    n = 0
    for z in range(9, 13):
        for x in range(col(BOX[0], z), col(BOX[2], z) + 1):
            for y in range(row(BOX[3], z), row(BOX[1], z) + 1):
                p = f'{ROOT}{z}/{x}/{y}.png'
                if z < 12 or not os.path.exists(p): os.makedirs(os.path.dirname(p), exist_ok=True); Image.fromarray(tile(z, x, y)).save(p, optimize=True); n += 1
    print(n, 'new tiles')
