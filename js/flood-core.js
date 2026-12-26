/* Loads the 2D surface-flow solver (js/flood.wasm, source in tools/flood.c) and runs a storm through it. */
(function (root) {
  'use strict';
  /* grid: {rows, cols, cell, z, n, on, open}; the outer ring of cells must be off */
  function create(bytes, grid) {
    return WebAssembly.instantiate(bytes, {}).then(function (m) {
      var x = (m.instance || m).exports, N = grid.rows * grid.cols, B = x.memory.buffer, base = Infinity, i;
      var arr = function (p) { return new Float32Array(B, p, N); };
      for (i = 0; i < N; i++) if (grid.on[i] && grid.z[i] < base) base = grid.z[i];
      var z = arr(x.z_ptr()), n = arr(x.n_ptr()), on = arr(x.on_ptr());
      for (i = 0; i < N; i++) { on[i] = grid.on[i] ? 1 : 0; z[i] = grid.on[i] ? grid.z[i] - base : 0; n[i] = grid.n[i] || 0.05; }
      x.setup(grid.rows, grid.cols, grid.cell, grid.open === false ? 0 : 1);
      var qi = new Int32Array(B, x.in_idx(), 256), qv = new Float32Array(B, x.in_q(), 256);
      var f = { h: arr(x.h_ptr()), hmax: arr(x.hmax_ptr()), vmax: arr(x.vmax_ptr()), qx: function () { return arr(x.qx_ptr()); }, qy: function () { return arr(x.qy_ptr()); }, t: 0, x: x,
        step: function (rain, inflow, dtMax) {
          for (var k = 0; k < inflow.length; k++) { qi[k] = inflow[k][0]; qv[k] = inflow[k][1]; }
          var dt = x.step(rain, inflow.length, dtMax); f.t += dt; return dt; },
        error: function () { return (x.in_vol() - x.out_vol() - x.volume()) / x.in_vol(); } };
      return f;
    });
  }
  /* Rain storm: a triangle that peaks 40% of the way through. Returns mm/h at time t (s). */
  function stormRate(t, totalMm, hours) {
    var d = hours * 3600, p = 0.4 * d, top = 2 * totalMm / hours;
    return t < 0 || t > d ? 0 : t < p ? top * t / p : top * (d - t) / (d - p);
  }
  /* Storm drains as a one-way network: links = [from cell, to cell, slope, ...], upstream first. Each cell's drain takes
     water off the surface up to its size, and passes it on at the Manning rate for a rectangular channel (side x side m). */
  function drains(f, links, cell, side) {
    var n = links.length / 3, A = cell * cell, N = 0.018, Q = new Float32Array(n), V = new Float32Array(n), from = new Int32Array(n), to = new Int32Array(n), S = new Float32Array(n);
    for (var i = 0; i < n; i++) { from[i] = links[3 * i]; to[i] = links[3 * i + 1]; S[i] = Math.sqrt(links[3 * i + 2]); }
    return { Q: Q, V: V, step: function (dt) {
      for (var i = n - 1; i >= 0; i--) {              // downstream first, so water moves one cell at most in a step
        var vol = f.h[from[i]] * A; if (vol < 0.05) { Q[i] = V[i] = 0; continue; }
        var y = Math.min(side, vol / (side * cell)), a = side * y, v = Math.pow(a / (side + 2 * y), 2 / 3) * S[i] / N, m = Math.min(a * v * dt, vol);
        Q[i] = m / dt; V[i] = Q[i] / a; f.h[from[i]] -= m / A; f.h[to[i]] += m / A;
      } } };
  }
  /* s: {rainMm, hours, runoff 0-1, lagH, after h}. frame(f, t, rain mm/h, flows) every `every` seconds. */
  function run(f, meta, s, every, frame) {
    var end = (s.hours + s.after) * 3600, next = 0, store = meta.inlets.map(function () { return 0; });
    var at = meta.inlets.map(function (p) { return p.r * meta.cols + p.c; }), flows = at.map(function (i) { return [i, 0]; });
    for (;;) {
      if (f.t >= next - 1e-3) { frame(f, f.t, stormRate(f.t, s.rainMm, s.hours), flows); if (f.t >= end - 1e-3) return f; next += every; }
      var r = stormRate(f.t, s.rainMm, s.hours) * s.runoff / 3.6e6;
      flows = at.map(function (i, k) { return [i, store[k] / (s.lagH * 3600)]; });
      var dt = f.step(r, flows, Math.min(10, Math.max(next - f.t, 0.01))); if (s.net) s.net.step(dt);
      for (var k = 0; k < at.length; k++) store[k] += dt * (r * meta.inlets[k].km2 * 1e6 - flows[k][1]);
    }
  }
  function loadGrid(meta, terr, cells) {
    var N = meta.rows * meta.cols, z = new Float64Array(N), n = new Float64Array(N), on = new Uint8Array(N), city = new Uint8Array(N);
    for (var i = 0; i < N; i++) { on[i] = terr[i] !== 65535 ? 1 : 0; z[i] = on[i] ? terr[i] / 50 + 500 : 0; n[i] = cells[i] / 1000; city[i] = cells[2 * N + i] & 1; }
    return { rows: meta.rows, cols: meta.cols, cell: meta.cell, z: z, n: n, on: on, city: city, count: cells.subarray(N, 2 * N) };
  }
  var api = { create: create, stormRate: stormRate, run: run, drains: drains, loadGrid: loadGrid };
  if (typeof module !== 'undefined') module.exports = api; else root.FloodCore = api;
})(typeof self !== 'undefined' ? self : this);
