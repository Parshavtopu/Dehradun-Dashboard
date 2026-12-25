# Dehradun flood planning dashboard

A static site (no build step) published with GitHub Pages: https://parshavtopu.github.io/Dehradun-Dashboard/

| Page | Purpose |
|---|---|
| `index.html` | Get started |
| `dashboard.html` | Waterlogging places, slum settlements, flood test with 3D buildings, my list, tutorial |
| `sources.html` | Source, detail and limits of every layer |
| `classic.html`, `admin.html` | The earlier dashboard and its upload tool. They read `data/`; the new pages read `layers/` |

## Run it on your computer
`python -m http.server 8000`, then open http://localhost:8000. 3D buildings need a server that supports range requests (GitHub Pages does); with Python use `pip install rangehttpserver` and `python -m RangeHTTPServer 8000`.

## Rebuild the layers
`python tools/build_layers.py "<paper work folder>"` clips and converts the December 2026 research files into `layers/`.
`python tools/chirps_storms.py` reads CHIRPS daily rain and writes `layers/storms.json`.

## Flood test
`tools/flood.c` is the solver, compiled with `sh tools/build_solver.sh`. `node --test tests/flood.test.js` checks it against known answers. It is a simplified 2D model, not HEC-RAS; inputs for a real HEC-RAS model are in `layers/dehradun_hecras_inputs.zip`.

Design rules are in `DESIGN.md`.
