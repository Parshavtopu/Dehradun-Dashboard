/* Runs one storm off the main thread and posts a picture of the water every 5 minutes of storm time. */
importScripts('flood-core.js');
var base;
function get(u, k) { return fetch('../' + u).then(function (r) { if (!r.ok) throw new Error(u); return r[k](); }); }
onmessage = function (e) {
  var s = e.data, every = 300;
  base = base || Promise.all([get('layers/sim.json', 'json'), get('layers/sim_terrain.bin', 'arrayBuffer'), get('layers/sim_cells.bin', 'arrayBuffer'), get('js/flood.wasm', 'arrayBuffer')]);
  base.then(function (a) {
    var meta = a[0], g = FloodCore.loadGrid(meta, new Uint16Array(a[1]), new Uint8Array(a[2])), city = [], i;
    for (i = 0; i < g.city.length; i++) if (g.city[i]) city.push(i);
    city = Int32Array.from(city); var area = meta.cell * meta.cell / 1e6, total = (s.hours + s.after) * 3600;
    postMessage({ type: 'start', cells: city, frames: Math.round(total / every) + 1, every: every });
    return FloodCore.create(a[3], g).then(function (f) {
      FloodCore.run(f, meta, s, every, function (f, t, rain, flows) {
        var d = new Uint16Array(city.length), wet = 0, deep = 0, b = 0;
        for (var k = 0; k < city.length; k++) { var h = f.h[city[k]]; d[k] = Math.min(65535, h * 1000); if (h > 0.15) wet++; if (h > deep) deep = h; if (h > 0.3) b += g.count[city[k]]; }
        postMessage({ type: 'frame', t: t, rain: rain, d: d, area: wet * area, deep: deep, buildings: b, flows: flows.map(function (q) { return q[1]; }) }, [d.buffer]);
      });
      var m = new Uint16Array(city.length), n = 0; for (var k = 0; k < city.length; k++) { m[k] = Math.min(65535, f.hmax[city[k]] * 1000); if (f.hmax[city[k]] > 0.3) n += g.count[city[k]]; }
      postMessage({ type: 'done', max: m, buildings: n, error: f.error() }, [m.buffer]);
    });
  }).catch(function (x) { base = null; postMessage({ type: 'fail', text: String(x && x.message || x) }); });
};
