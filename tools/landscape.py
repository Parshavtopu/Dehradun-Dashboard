"""Background picture of the dark look: Sentinel-2 true colour, 14 Nov 2025, 10 m, grey outside the city and in colour inside it.

    python tools/landscape.py      (needs rasterio, numpy, scipy, Pillow, shapely, and internet)

Writes layers/land/{z}/{x}/{y}.jpg for the dark look and layers/landlight/ for the light one: web map tiles of 512 px, zoom 8 to 13. Contains modified Copernicus Sentinel data 2025.
"""
import json, math, os, numpy as np, rasterio
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from rasterio.warp import transform_geom
from scipy.ndimage import gaussian_filter
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = ['https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/%s/2025/11/%s_0_L2A/TCI.tif' % t for t in (('44/R/KU', 'S2C_44RKU_20251114'), ('43/R/GP', 'S2C_43RGP_20251114'))]
Z = 13; WORLD = 20037508.342789244; TILE = 2 * WORLD / 2 ** Z; PX = TILE / 512
m = lambda lon, lat: (lon * WORLD / 180, math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * 6378137)
(x0, y0), (x1, y1) = m(77.80, 30.13), m(78.29, 30.55); a, b = int((x0 + WORLD) // TILE), int((x1 + WORLD) // TILE); c, d = int((WORLD - y1) // TILE), int((WORLD - y0) // TILE)
W, H = (b - a + 1) * 512, (d - c + 1) * 512; box = (a * TILE - WORLD, WORLD - (d + 1) * TILE, (b + 1) * TILE - WORLD, WORLD - c * TILE); T = from_bounds(*box, W, H)
def read(url):
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MULTIPLEX='YES'), rasterio.open(url) as s, WarpedVRT(s, crs='EPSG:3857', transform=T, width=W, height=H, resampling=Resampling.cubic, src_nodata=0, nodata=0) as v: return v.read()
cache = os.environ.get('LAND_CACHE')
if cache and os.path.exists(cache): img = np.load(cache)
else:
    img = read(SRC[0]); two = read(SRC[1]); hole = gaussian_filter((img.min(0) == 0).astype('float32'), 6) > 0.02; img[:, hole] = two[:, hole]; del two
    if cache: np.save(cache, img)
city = json.load(open(ROOT + '/layers/city.geojson'))['features'][0]['geometry']
inside = gaussian_filter(rasterize([(transform_geom('EPSG:4326', 'EPSG:3857', city), 1)], (H, W), transform=T).astype('float32'), 1.5)
f = lambda k: img[k].astype('float32') / 255
y = 0.3 * f(0) + 0.59 * f(1) + 0.11 * f(2); lo, hi = np.percentile(y[::4, ::4], (1, 99.3)); s = np.clip((y - lo) / (hi - lo), 0, 1); local = s - gaussian_filter(s, 12)
green = np.clip((f(1) - np.maximum(f(0), f(2))) * 14 + 0.25, 0, 1)      # plants keep their colour, roofs and roads go grey
fade = lambda n: np.clip(np.minimum(np.arange(n), np.arange(n)[::-1]) / 900, 0, 1).astype('float32')      # the picture's edge melts into the ground colour
e = np.minimum(fade(H)[:, None], fade(W)[None]); e = e * e * (3 - 2 * e)
def picture(light):
    ground = (247, 248, 250) if light else (12, 12, 13); out = np.empty((H, W, 3), 'uint8')
    for k, gain in enumerate((0.84, 0.98, 0.56)):
        plant = np.clip((y + (f(k) - y) * 2.1 - lo) / (hi - lo), 0, 1) * gain + 0.3 * local + 0.05
        if light: town = 0.60 + 0.34 * s ** 0.7 + 0.5 * local; plant = np.clip(0.36 + plant * 0.95, 0, 0.92); around = ground[k] / 255 - 0.005 + 0.06 * (s - 0.35) + 0.22 * local
        else: town = s * 0.5 + 0.3 * local + 0.05; around = 0.055 + 0.36 * s ** 0.85 + 0.42 * local
        col = np.clip(around * (1 - inside) + (town * (1 - green) + plant * green) * inside, 0, 1) * 255
        out[..., k] = col * e + ground[k] * (1 - e)
    return Image.fromarray(out), ground
for name in ('land', 'landlight'):
    im, ground = picture(name == 'landlight'); n = size = 0
    if os.environ.get('LAND_LOOK'): im.save(os.environ['LAND_LOOK'] % name, quality=90)
    for z in range(Z, 7, -1):
        k = 2 ** (Z - z); big = im.resize((W // k, H // k), Image.LANCZOS) if k > 1 else im
        px, py = a * 512 // k, c * 512 // k      # place of the picture's corner in this zoom's pixels
        for tx in range(px // 512, (px + big.width - 1) // 512 + 1):
            for ty in range(py // 512, (py + big.height - 1) // 512 + 1):
                t = Image.new('RGB', (512, 512), ground); t.paste(big, (px - tx * 512, py - ty * 512)); p = f'{ROOT}/layers/{name}/{z}/{tx}/{ty}.jpg'; os.makedirs(os.path.dirname(p), exist_ok=True); t.save(p, quality=74, optimize=True, progressive=True); n += 1; size += os.path.getsize(p)
    print(name, n, 'tiles', round(size / 1e6, 1), 'MB', W, H)
