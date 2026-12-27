# Dehradun water planning

A decision support system for Integrated Urban Water Management (IUWM): recharge, rainwater harvesting, parks that can hold storm water, and flooding.

A static site (no build step) published with GitHub Pages: https://parshavtopu.github.io/Dehradun-Dashboard/

| Page | Purpose |
|---|---|
| `index.html` | Get started |
| `dashboard.html` | Waterlogging places, settlements, rainwater (parks, recharge, roofs), flood simulation with 3D buildings, my list, tutorial |
| `sources.html` | Source, detail and limits of every layer |
| `hecras.html` | Steps to run HEC-RAS 2D on your own computer and show the result here |

## Run it on your computer
On Windows, run `start_server.ps1` and open http://localhost:8080. With Python: `python -m http.server 8000`, then open http://localhost:8000. 3D buildings need a server that supports range requests (GitHub Pages does); with Python use `pip install rangehttpserver` and `python -m RangeHTTPServer 8000`.

## Rebuild the layers
`python tools/open_data.py <folder>` downloads the Overture Maps files for the city.
`python tools/slum_pockets.py "<City Development Plan pdf>" <folder>/segment.parquet` reads the 2007 slum pocket map.
`python tools/build_layers.py "<paper work folder>" <folder>` clips and converts the December 2026 research files into `layers/`.
`python tools/chirps_storms.py` reads CHIRPS daily rain and writes `layers/storms.json`.

## Street map
`js/map-key.js` holds the CARTO basemap key ([free for research](https://carto.com/basemaps/apikey/)). Limit the key to the site's host in CARTO's dashboard. The key works only on that host, so a local copy shows no street map unless the key is emptied; then OpenStreetMap tiles are used.

## Flood simulation
`tools/flood.c` is the solver, compiled with `sh tools/build_solver.sh`. `node --test tests/flood.test.js` checks it against known answers. `python tools/river_polygons.py` makes the river and stream outlines shown on the map from the Smart City water body files; calculations still use `layers/streams.geojson`. `python tools/building_tiles.py` makes the building tiles, kept out of those outlines on the map only. `python tools/drain_network.py` turns the mapped drains into a one-way network (`layers/drain_network.json`) and adds figures to each ward; run it after the other layer tools. `js/flow-lines.js` draws the moving lines. It is a simplified 2D model, not HEC-RAS; inputs for a real HEC-RAS model are in `layers/dehradun_hecras_inputs.zip`.

`python tools/export_layers.py "<paper work folder>" "<output folder>"` writes every layer as GeoTIFF and GeoPackage with a source list.
`python tools/import_hecras.py "Depth (Max).tif" "storm, version"` adds a HEC-RAS depth map to the site. Add `hecras10` or `hecras25` at the end for the 10-year or 25-year storm.

Run `python tools/stamp.py` after any change to `css/`, `js/` or `layers/`, so browsers load the new files together. `node --test tests/version.test.js` checks it.

## Security
Each page has a `Content-Security-Policy` line that allows scripts from this site only and map pictures from CARTO, OpenStreetMap and Esri. A new page needs the same line; a new outside service must be added to it in every page. Keep scripts in `js/`, not inside the pages. `node --test tests/security.test.js` checks this.
`tools/source/` holds the vector files that `tools/build_layers.py` reads, with only the columns it uses. Do not add contact details or access tokens to this repository.
GitHub runs all tests on every pull request (`.github/workflows/tests.yml`).

Design rules are in `DESIGN.md`.
