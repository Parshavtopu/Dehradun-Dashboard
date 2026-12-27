"""River and stream outlines for the map, from the Smart City water body polygons.

    python tools/river_polygons.py "<folder>/dehradun_gis_layers/11_Water_Bodies"

Writes layers/rivers.geojson. River islands are cut out of the rivers. Only the map uses this file: heights, distances and the
flood simulation still use the stream lines drawn from ground height (layers/streams.geojson).
Needs: geopandas.
"""
import os, sys
import geopandas as gpd, pandas as pd
from shapely.geometry import box
src = sys.argv[1]; out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'layers', 'rivers.geojson'); UTM = 'EPSG:32644'
def read(n): g = gpd.read_file(os.path.join(src, n, n + '.geojson')).to_crs(UTM); g['geometry'] = g.make_valid(); return g
r, s = read('river'), read('stream'); isl = r[r.sub_class == 'River Island'].union_all(); r = r[r.sub_class == 'River'].copy(); r['geometry'] = r.difference(isl)
g = gpd.GeoDataFrame(pd.concat([r.assign(kind='River'), s.assign(kind='Stream')]), crs=UTM)[['kind', 'water_body_name', 'geometry']].rename(columns={'water_body_name': 'name'})
g['ha'] = (g.area / 1e4).round(2); g['geometry'] = g.simplify(0.5); whole = len(g)
g = g.to_crs(4326).clip(box(77.86, 30.17, 78.24, 30.53)); g = g.explode(index_parts=False); g = g[g.geom_type == 'Polygon'].dissolve(by=['kind', 'name', 'ha'], as_index=False)       # the part the map can show
if os.path.exists(out): os.remove(out)
g.to_file(out, driver='GeoJSON', COORDINATE_PRECISION=6)
c = gpd.read_file(os.path.join(os.path.dirname(out), 'city.geojson')).to_crs(UTM).union_all(); u = g.to_crs(UTM); i = u.intersection(c).area
print(whole, 'outlines,', len(g), 'on the map;', {k: (int((i[g.kind == k] > 0).sum()), round(i[g.kind == k].sum() / 1e4, 1)) for k in ('River', 'Stream')}, '(count, ha) inside the city;', os.path.getsize(out) // 1024, 'KB')
