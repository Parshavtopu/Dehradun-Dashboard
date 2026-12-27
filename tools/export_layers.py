"""Write the dashboard's data as GIS files for QGIS or ArcGIS.

    python tools/export_layers.py "<paper work folder>" "<output folder>"

raster_layers/  GeoTIFF, WGS 84 / UTM 44N.   vector_layers/  GeoPackage, WGS 84 / UTM 44N.   SOURCES.csv  where each came from.
"""
import sys, os, csv, json
import numpy as np, rasterio, geopandas as gpd, pandas as pd
from rasterio.features import geometry_mask
from rasterio.warp import reproject, Resampling
SRC, DST = sys.argv[1:3]; ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); L = os.path.join(ROOT, 'layers')
RD, VD = os.path.join(DST, 'raster_layers'), os.path.join(DST, 'vector_layers'); os.makedirs(RD, exist_ok=True); os.makedirs(VD, exist_ok=True)
G = os.path.join(SRC, 'GIS layer for paper'); rows = []
def tif(name, a, prof, nod, desc, unit, src, tags=None):
    p = dict(driver='GTiff', height=a.shape[0], width=a.shape[1], count=1, dtype=a.dtype, crs='EPSG:32644', transform=prof, nodata=nod, compress='deflate', tiled=True)
    with rasterio.open(os.path.join(RD, name + '.tif'), 'w', **p) as w: w.write(a, 1); w.set_band_description(1, desc[:80]); w.update_tags(**{k: str(v) for k, v in (tags or {}).items()})
    rows.append(['raster_layers/' + name + '.tif', desc, unit, src])
R = rasterio.open(os.path.join(SRC, 'Flood Drive Data/ML_ready_TIFs/04_stacks/Predictors_RF_XGB.tif')); T = R.transform; ml = 'Research layers, December 2026 (Predictors_RF_XGB.tif)'
B = [('elevation', 'Ground height', 'm above sea level', 'SRTM 1 arc-second'), ('slope', 'Slope', 'degrees', 'from SRTM'), ('northness', 'Northness of slope', '-1 to 1', 'from SRTM'), ('eastness', 'Eastness of slope', '-1 to 1', 'from SRTM'),
     ('plan_curvature', 'Plan curvature', '', 'from SRTM'), ('profile_curvature', 'Profile curvature', '', 'from SRTM'), ('tpi', 'Topographic position index', 'm', 'from SRTM'), ('twi', 'Topographic wetness index', '', 'from SRTM'),
     ('hand', 'Height above the nearest stream', 'm', 'from SRTM'), ('distance_to_river', 'Distance to river', 'm', 'from streams'), ('drainage_density', 'Drainage density', 'as in the research file', 'from streams'), ('distance_to_road', 'Distance to main road', 'm', 'from roads'),
     ('building_cover', 'Share of cell under buildings', '0 to 1', 'Google Open Buildings V3'), ('ndvi', 'Vegetation index', '', 'Sentinel-2'), ('ndbi', 'Built-up index', '', 'Sentinel-2'), ('mndwi', 'Water index', '', 'Sentinel-2')]
S = {}
for i, (n, d, u, s) in enumerate(B): S[n] = R.read(i + 1).astype('float32'); tif(n, S[n], T, R.nodata if R.nodata is not None else -9999, d, u, f'{ml}, {s}')
city = S['elevation'] > -9000
for n, f, d, src in [('water_signal_8_rains', 'Flood Layers/Frequency_8_events.tif', 'How many of 8 heavy rains were followed by darker radar ground', 'Sentinel-1, research layers, December 2026'), ('land_cover', 'LC_class.tif', 'Land cover code: 10 trees, 20 shrubs, 30 grass, 40 cropland, 50 built-up, 60 bare, 80 water', 'Research layer LC_class.tif, codes match ESA WorldCover')]:
    with rasterio.open(os.path.join(G, f)) as r: tif(n, r.read(1), r.transform, r.nodata, d, 'count, 255 is no data' if 'water' in n else 'code', src); assert r.crs.to_epsg() == 32644, r.crs
with rasterio.open(os.path.join(G, 'LC_class.tif')) as r: lc = np.zeros(city.shape, 'uint8'); reproject(rasterio.band(r, 1), lc, dst_transform=T, dst_crs='EPSG:32644', resampling=Resampling.mode)
# same rule as tools/build_layers.py
bc, sp = S['building_cover'], S['slope']; bed = (S['hand'] < 1) & (S['distance_to_river'] < 30) | (lc == 80)
k = np.full(city.shape, 4, 'u1'); k[(bc >= .3) | (lc == 50)] = 3; k[(k == 4) & (sp <= 6)] = 2; k[(k == 2) & (bc < .1) & (sp <= 3)] = 1; k[bed] = 5; k[~city] = 0
tags = {str(i + 1): c['label'] for i, c in enumerate(json.load(open(os.path.join(L, 'rasters.json')))['recharge']['classes'])}
tif('recharge_ground', k.astype('uint8'), T, 0, 'Ground that could take rain in. ' + '; '.join(f'{a} {b}' for a, b in tags.items()), 'class', 'Screening rule made for the dashboard from slope, building cover, land cover and HAND. Not a groundwater model.', tags)
print('recharge km2', {i: round(float((k == i).sum()) * T.a * -T.e / 1e6, 2) for i in range(1, 6)})
SC = 'Georeferenced by the author from the Dehradun Smart City GIS portal. Date of copying not recorded.'; OSM = 'OpenStreetMap contributors through Overture Maps, release 2026-12-16 (ODbL licence)'
V = [('city', 'city_outline_60_wards', 'Outer city outline of the 2011 Census, 60 wards. The 60 inner ward lines are not included.', 'Research AOI'), ('wards', 'present_wards', 'Present-day wards, cut to the city outline', SC), ('rivers', 'rivers_and_streams', 'River and stream outlines, islands cut out', SC), ('streams', 'stream_lines', 'Stream lines of order 3 and above', 'Research layer Streamsfinal.shp'),
     ('main_roads', 'main_roads', 'Main roads', 'Research layer Road network.shp'), ('areas', 'waterlogging_areas', 'Areas flagged in 4 or more of 8 rains. A list to inspect, not proven flooding.', 'From the water signal layer'), ('reported_places', 'reported_waterlogging', 'Reported waterlogging places', 'Research file Reported_places.csv'),
     ('settlements', 'slum_settlements', '15 named places (source = site) and 93 pockets (source = cdp)', 'Site visits by the author; City Development Plan 2007, Map 3.1.1, 20 to 100 m off in places'), ('parks', 'parks_and_grounds', 'Parks and grounds with storm water they could hold (m3)', OSM + '; volumes calculated for the dashboard'), ('water_tanks', 'water_tanks', 'Water tanks', OSM),
     ('tubewells', 'tube_wells', 'Tube wells', SC), ('drains', 'storm_drains', 'Storm water drains', SC), ('sensors', 'environment_sensors', 'Environment sensors', SC), ('bus_stops', 'bus_stops', 'City bus stops', SC), ('waste_bins', 'waste_containers', 'Solid waste containers', SC), ('fire_station', 'fire_station', 'Fire station', SC), ('lineaments', 'lineaments', 'Lineaments', 'File in the earlier dashboard. Source not recorded.')]
for f, n, d, s in V:
    g = gpd.read_file(os.path.join(L, f + '.geojson')).to_crs(32644); p = os.path.join(VD, n + '.gpkg')
    if os.path.exists(p): os.remove(p)
    g.to_file(p, driver='GPKG', layer=n); rows.append([f'vector_layers/{n}.gpkg', d, f'{len(g)} features', s])
c = gpd.read_file(os.path.join(L, 'city.geojson')).to_crs(32644).union_all()
b = gpd.read_file(os.path.join(G, 'Building V3/Building_FootprintV3.shp'), bbox=gpd.GeoSeries([c], crs=32644), columns=[])[['geometry']]; b['geometry'] = b.make_valid(); b = b[b.centroid.within(c)].to_crs(32644).reset_index(drop=True); b['area_m2'] = b.area.round(1)
p = os.path.join(VD, 'buildings.gpkg'); b.to_file(p, driver='GPKG', layer='buildings'); rows.append(['vector_layers/buildings.gpkg', 'Building outlines inside the city', f'{len(b)} features', 'Google Open Buildings V3'])
with open(os.path.join(DST, 'SOURCES.csv'), 'w', newline='', encoding='utf-8-sig') as f: w = csv.writer(f); w.writerow(['File', 'What it shows', 'Unit or count', 'Source']); w.writerows(rows)
print(len(rows), 'layers, buildings', len(b))
