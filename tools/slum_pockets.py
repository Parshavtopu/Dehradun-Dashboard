"""Place the poverty pockets of the City Development Plan (2007, Map 3.1.1, PDF page 30) on the map.

    python tools/slum_pockets.py "<City Development Plan_Dehradun.pdf>" <segment.parquet from tools/open_data.py>

The map is drawn as vectors in the PDF, so symbols are read exactly. It has no coordinates, so it is fitted to
today's roads: a start from three known junctions, then a fit of its road lines to OpenStreetMap roads (Overture).
Needs: pymupdf geopandas pyarrow scipy.
"""
import sys, os, numpy as np, geopandas as gpd, pyarrow.parquet as pq, pymupdf
from shapely import from_wkb
from shapely.geometry import Point
from scipy.spatial import cKDTree
from scipy.optimize import least_squares
from pyproj import Transformer
HERE = os.path.dirname(os.path.abspath(__file__))
page = pymupdf.open(sys.argv[1])[29]
MAIN = ([1, .67, 0], [1, 0, 0], [.51, .51, .51], [.41, .41, .41])
def lines(test):
    o = []
    for x in page.get_drawings():
        c = [round(z, 2) for z in x['color']] if x['color'] else None
        if c and test(c, round(x['width'], 1)) and 60 < x['rect'].x0 and x['rect'].x1 < 862:
            for it in x['items']:
                if it[0] == 'l':
                    a, b = it[1], it[2]; n = max(1, int(np.hypot(b.x - a.x, b.y - a.y) / 2))
                    o += [(a.x + (b.x - a.x) * t, -a.y - (b.y - a.y) * t) for t in np.linspace(0, 1, n + 1)]
    return np.array(o)
main = lines(lambda c, w: c in MAIN); road = lines(lambda c, w: c in MAIN or (c == [0, 0, 0] and w == .7))
S = pq.read_table(sys.argv[2]).to_pandas(); S = S[S.subtype == 'road']; S['geometry'] = from_wkb(S.geometry)
S = gpd.GeoDataFrame(S, crs=4326).to_crs(32644)
def tree(cls):
    return cKDTree(np.array([l.interpolate(d).coords[0][:2] for l in S[S['class'].isin(cls)].geometry for d in np.arange(0, l.length + 15, 15)]))
Tm, Ta = tree(['trunk', 'primary', 'motorway']), tree(['trunk', 'primary', 'motorway', 'secondary', 'tertiary', 'unclassified'])
aff = lambda r, P: np.c_[r[0] * P[:, 0] + r[1] * P[:, 1] + r[2] * 1e3, r[3] * P[:, 0] + r[4] * P[:, 1] + r[5] * 1e3]
known = [((429.8, -489.9), (78.0419, 30.3245)), ((497.7, -653.0), (78.0570, 30.2950)), ((278.6, -433.4), (78.0117, 30.3334))]  # Clock Tower, Rispana Bridge, Ballupur
src = np.array([k[0] for k in known]); dst = np.array([Transformer.from_crs(4326, 32644, always_xy=True).transform(*k[1]) for k in known])
q = least_squares(lambda q: (aff([q[0], -q[1], q[2], q[1], q[0], q[3]], src) - dst).ravel(), [19.7, 0, 206, 3368]).x
r = np.array([q[0], -q[1], q[2], q[1], q[0], q[3]]); k = q[0]
for fs, P, t in ((60, main, Tm), (60, road, Ta), (40, road, Ta)):
    lo = np.array([k * .94, -k * .05, r[2] - .6, -k * .05, k * .94, r[5] - .6]); hi = np.array([k * 1.06, k * .05, r[2] + .6, k * .05, k * 1.06, r[5] + .6])
    r = least_squares(lambda r: t.query(aff(r, P))[0], np.clip(r, lo + 1e-6, hi - 1e-6), bounds=(lo, hi), loss='soft_l1', f_scale=fs, x_scale=[.1, .1, .05, .1, .1, .05]).x
e = Ta.query(aff(r, road))[0]; print('road misfit m: median', np.median(e).round(), 'three quarters under', np.percentile(e, 75).round())
P = np.array([((x[0] + x[2]) / 2, -(x[1] + x[3]) / 2) for x in page.get_text('words') if x[4] == '!(' and x[0] < 862])
G = gpd.GeoDataFrame(geometry=[Point(*k) for k in aff(r, P)], crs=32644).to_crs(4326); print(len(G), 'pockets')
G.to_file(os.path.join(HERE, 'source', 'slum_pockets_2007.geojson'), driver='GeoJSON', COORDINATE_PRECISION=6)
