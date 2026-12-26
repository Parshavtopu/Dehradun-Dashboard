"""Design rain for the flood test from CHIRPS v3.0 daily rain (sat), June to September 1998 to 2025.

    python tools/chirps_storms.py

Reads only the cells over Dehradun from https://data.chc.ucsb.edu (public). Keeps the daily city mean in
layers/chirps_daily_city.csv, so later runs fetch only missing days. Needs: rasterio numpy.
"""
import csv, datetime as dt, json, os
from concurrent.futures import ThreadPoolExecutor
import numpy as np, rasterio
from rasterio.windows import from_bounds

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'layers')
CSV = os.path.join(OUT, 'chirps_daily_city.csv'); BOX = (77.95, 30.25, 78.12, 30.42); YEARS = range(1998, 2026)
URL = '/vsicurl/https://data.chc.ucsb.edu/products/CHIRPS/v3.0/daily/final/sat/{0:%Y}/chirps-v3.0.sat.{0:%Y.%m.%d}.tif'

def fetch(d):
    for k in range(3):
        try:
            with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'), rasterio.open(URL.format(d)) as r:
                return d.isoformat(), round(float(r.read(1, window=from_bounds(*BOX, r.transform)).mean()), 2)
        except rasterio.errors.RasterioIOError as e: err = e
    raise err

have = {r['date']: float(r['mm']) for r in csv.DictReader(open(CSV))} if os.path.exists(CSV) else {}
want = [dt.date(y, 6, 1) + dt.timedelta(i) for y in YEARS for i in range(122)]
with ThreadPoolExecutor(12) as pool: have.update(pool.map(fetch, [d for d in want if d.isoformat() not in have]))
with open(CSV, 'w', newline='') as f: w = csv.writer(f); w.writerow(['date', 'mm']); w.writerows(sorted(have.items()))

peak = np.array([max(v for k, v in have.items() if k[:4] == str(y)) for y in YEARS])
def gumbel(x):                                          # L-moments
    x = np.sort(x); n = len(x); b0 = x.mean(); b1 = (np.arange(n) * x).sum() / n / (n - 1); a = (2 * b1 - b0) / np.log(2)
    return b0 - 0.5772157 * a, a
level = lambda p, T: p[0] - p[1] * np.log(-np.log(1 - 1 / T))
fit = gumbel(peak); rng = np.random.default_rng(1)
boot = [gumbel(level(fit, 1 / (1 - rng.random(len(peak))))) for _ in range(4000)]
storms = [dict(years=T, mm=round(float(level(fit, T))), low=round(float(np.percentile([level(b, T) for b in boot], 5))), high=round(float(np.percentile([level(b, T) for b in boot], 95)))) for T in (2, 10, 25, 100)]
s = np.sort(peak); pp = (np.arange(1, len(s) + 1) - .44) / (len(s) + .12)
print('annual maxima', dict(zip(YEARS, peak.round(1)))); print('gumbel fit r', np.corrcoef(s, level(fit, 1 / (1 - pp)))[0, 1]); print(storms)
json.dump(dict(source='CHIRPS v3.0 daily (sat), June to September 1998 to 2025, mean of cells over Dehradun', method='Largest one-day rain of each year, Gumbel by L-moments, 90% range by bootstrap', storms=storms), open(os.path.join(OUT, 'storms.json'), 'w'), indent=1)

# how CHIRPS compares with the station for the storms in the research
STATION = {'2020-07-27': 87, '2021-07-05': 66, '2021-07-22': 126, '2022-08-29': 67, '2022-09-22': 49, '2023-07-24': 53, '2024-08-23': 53, '2024-09-28': 34, '2025-07-08': 49, '2025-08-06': 64, '2025-08-11': 130}
for k, v in STATION.items():
    d = dt.date.fromisoformat(k); print(k, 'station 24 h', v, 'CHIRPS day before, day', [have.get((d + dt.timedelta(i)).isoformat()) for i in (-1, 0)])
