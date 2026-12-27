DEHRADUN: INPUTS FOR A REAL HEC-RAS 2D MODEL
All layers are WGS 84 / UTM zone 44N (EPSG:32644). Heights are metres (EGM96), from SRTM 1 arc-second.
The full steps are on the website, page hecras.html.

FILES
terrain_extended.tif          Use this one. terrain_prepared with its edge heights copied about 130 m outward, so boundary lines have ground.
terrain_prepared.tif          SRTM heights with bumps cut along streams and small pits filled. 29.542 m cells.
terrain_original.tif          The same before cutting and filling.
perimeter_2D_area.shp         2D flow area: the city outline plus about 590 m. Its .prj file sets the projection.
city_outline_60_wards.shp     City outline.
boundary_lines.shp            Inflow 1-12 (150 m each) and Out 1-12, just outside the 2D area. Import them in RAS Mapper.
flow_*.u01                    HEC-RAS 6.6 flow files for the 138, 191 and 218 mm storms. They need the area name Dehradun2D and these lines.
river_inflow_points.shp       Where rivers enter. "inflow" matches the inflow columns in the storm tables. km2 is the land upstream.
landcover_worldcover.tif      Land cover codes.   mannings_n.csv: a starting roughness for each code.
storms/*.csv                  Rain and river flow every 15 minutes for four storms, the same as the website's flood test.

LIMITS
SRTM cells are 30 m. River banks, bridges, culverts, walls and drains are not in this terrain.
Replace it with a surveyed or drone terrain and river cross-sections before using depths for design.
Manning's n values are textbook starting values and are not calibrated for Dehradun.
River flows are estimated from rain and upstream area, not measured.
