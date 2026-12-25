DEHRADUN: INPUTS FOR A REAL HEC-RAS 2D MODEL
All layers are WGS 84 / UTM zone 44N (EPSG:32644). Heights are metres (EGM96), from SRTM 1 arc-second.

FILES
terrain_original.tif          Research elevation layer (Dec 2026) inside the city, the same SRTM source outside it. 29.542 m cells.
terrain_prepared.tif          The same, with DEM bumps cut along streams that drain 0.5 km2 or more, and the pits left over filled.
                              This is the terrain the dashboard's flood test uses.
perimeter_2D_area.shp         2D flow area: the 60-ward city outline plus about 590 m.
city_outline_60_wards.shp     City outline.
river_inflow_points.shp       Where rivers enter, with the upstream area (km2) that drains to each point.
landcover_worldcover.tif      Land cover codes. mannings_n.csv gives a starting roughness for each code.
Rain and river-flow tables     Run a flood test on the dashboard and press "Save rain and river flow (CSV)".

STEPS (HEC-RAS 6 or later, on Windows)
1. New project, SI units. In RAS Mapper set the projection to EPSG:32644.
2. RAS Mapper > Terrains > Create new terrain, and choose terrain_prepared.tif.
3. Map Layers > Land Cover > Manning's n: add landcover_worldcover.tif and type the values from mannings_n.csv.
4. Geometry > 2D Flow Areas: import perimeter_2D_area.shp. Cell size 30 m. Generate the mesh.
5. Draw boundary condition lines: an inflow line at each large point in river_inflow_points.shp,
   and "normal depth" lines where rivers leave in the south and west.
6. Unsteady flow data: paste the river flows, and add the rain as precipitation on the 2D area.
7. Run unsteady flow. Start with a 5 second time step, then check volume error and Courant number.

LIMITS
SRTM cells are 30 m. River banks, bridges, culverts, walls and drains are not in this terrain.
Replace it with a surveyed or drone terrain and river cross-sections before using depths for design.
Manning's n values are textbook starting values and are not calibrated for Dehradun.
