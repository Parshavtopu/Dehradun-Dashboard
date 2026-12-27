"""Building tiles for the map, with buildings kept out of the river and stream outlines.

    python tools/building_tiles.py "<...>/Building_FootprintV3.shp"

Writes layers/buildings.pmtiles. A building with half or more of its outline inside a river or stream is not drawn; one that
reaches over the edge is cut at the edge. This is for the drawing only: building counts and roof areas elsewhere use every outline.
Run tools/river_polygons.py first. Needs: geopandas, numpy and the tippecanoe program.
"""
import json, os, subprocess, sys, tempfile
import geopandas as gpd, numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); L = lambda n: os.path.join(ROOT, 'layers', n); UTM = 'EPSG:32644'
s = json.load(open(L('sim.json'))); city = gpd.read_file(L('city.geojson')).to_crs(UTM).union_all()
b = gpd.read_file(sys.argv[1], columns=['area_in_me']); b['geometry'] = b.make_valid(); c = b.centroid; k = c.within(city); b = b[k].reset_index(drop=True); c = c[k].reset_index(drop=True); n = len(b)
b['c'] = ((s['y0'] - c.y.values) / s['cell']).astype(int) * s['cols'] + ((c.x.values - s['x0']) / s['cell']).astype(int); b['m2'] = b.area_in_me.round().astype(int)
r = gpd.read_file(L('rivers.geojson')).to_crs(UTM); r['geometry'] = r.make_valid(); water = r.union_all(); parts = gpd.GeoDataFrame(geometry=list(r.explode(index_parts=False).geometry), crs=UTM)
i = gpd.sjoin(b[['geometry']], parts, predicate='intersects').index.unique(); t = b.geometry.loc[i]; out = t.difference(water.buffer(0.5)); gone = out.area < t.area / 2
b.loc[i, 'geometry'] = out; b = b.drop(index=i[gone.values]); b = b.explode(index_parts=False); b = b[(b.geom_type == 'Polygon') & (b.area > 1)]
with tempfile.TemporaryDirectory() as d:
    b[['geometry', 'c', 'm2']].to_crs(4326).to_file(d + '/b.geojsonl', driver='GeoJSONSeq', COORDINATE_PRECISION=7)
    subprocess.run(['tippecanoe', '-q', '-f', '-o', L('buildings.pmtiles'), '-l', 'buildings', '-Z13', '-z15', '--generate-ids', '--no-feature-limit', '--no-tile-size-limit', '--no-tiny-polygon-reduction', d + '/b.geojsonl'], check=True)
print(n, 'buildings;', int(gone.sum()), 'left out,', int((~gone).sum()), 'cut at the edge;', os.path.getsize(L('buildings.pmtiles')) // 1024, 'KB')
