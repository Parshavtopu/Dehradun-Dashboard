// node --test tests/flood.test.js      Checks the solver against cases with a known answer.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const C = require('../js/flood-core.js'), WASM = fs.readFileSync(path.join(__dirname, '../js/flood.wasm'));
function box(rows, cols, cell, zf, nn, open) {
  const N = rows * cols, z = new Float64Array(N), n = new Float64Array(N).fill(nn), on = new Uint8Array(N);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { z[r * cols + c] = zf(r, c); on[r * cols + c] = r && c && r < rows - 1 && c < cols - 1 ? 1 : 0; }
  return { rows, cols, cell, z, n, on, open };
}
test('still water stays still over a bumpy bed', async () => {
  const g = box(22, 22, 30, (r, c) => Math.sin(r) + Math.cos(c * 2), .05, false), f = await C.create(WASM, g);
  const base = Math.min(...g.z.filter((_, i) => g.on[i])); g.on.forEach((o, i) => { if (o) f.h[i] = 5 - g.z[i]; });
  for (let k = 0; k < 2000; k++) f.step(0, [], 10);
  let e = 0; g.on.forEach((o, i) => { if (o) e = Math.max(e, Math.abs(f.h[i] + g.z[i] - 5)); }); assert.ok(e < 1e-4, 'moved ' + e + ' m');
});
test('no water is created or lost', async () => {
  const f = await C.create(WASM, box(40, 40, 30, (r, c) => 20 - .3 * c + Math.sin(r * 3) * .4, .06));
  for (let k = 0; k < 3000; k++) f.step(k < 1000 ? 2e-5 : 0, [[20 * 40 + 2, 12]], 10);
  assert.ok(f.x.out_vol() > 0); assert.ok(Math.abs(f.error()) < 1e-4, 'error ' + f.error());
});
test('steady flow on a slope reaches Manning normal depth', async () => {
  const S = .003, n = .05, q = 1.5, f = await C.create(WASM, box(3, 202, 30, (r, c) => 100 - S * 30 * c, n, false));
  f.x.add_edge(202 + 200, S); while (f.t < 6 * 3600) f.step(0, [[202 + 1, q * 30]], 10);
  const want = Math.pow(n * q / Math.sqrt(S), .6), got = f.h[202 + 100]; assert.ok(Math.abs(got / want - 1) < .01, got + ' vs ' + want);
});
test('steady rain on a plane matches the kinematic wave answer', async () => {
  const S = .01, n = .05, i = 50 / 3.6e6, f = await C.create(WASM, box(3, 36, 30, (r, c) => 100 - S * 30 * c, n, false));
  f.x.add_edge(36 + 34, S); while (f.t < 3 * 3600) f.step(i, [], 10);
  const want = Math.pow(n * i * 17 * 30 / Math.sqrt(S), .6), got = f.h[36 + 17]; assert.ok(Math.abs(got / want - 1) < .05, got + ' vs ' + want);
});
test('storm drains keep the water volume and run at the Manning rate', async () => {
  const S = .01, side = .6, f = await C.create(WASM, box(3, 42, 30, () => 10, .05, false)), links = [], N = 40;
  for (let c = 1; c < N; c++) links.push(42 + c, 43 + c, S);
  const net = C.drains(f, links, 30, side), sum = () => f.h.reduce((t, x) => t + x, 0) * 900, W = .5 * 900; f.h[43] = .5;
  for (let k = 0; k < 60; k++) net.step(5);
  assert.ok(Math.abs(sum() / W - 1) < 1e-4, 'volume ' + sum() + ' of ' + W); assert.ok(f.h[42 + N] > 0 || f.h[60] > 0, 'water moved on');
  const want = side * side * Math.pow(side * side / (3 * side), 2 / 3) * Math.sqrt(S) / .018; assert.ok(Math.abs(net.Q[0] / want - 1) < .01, net.Q[0] + ' vs ' + want);
});
test('storm adds up to the chosen rain', () => {
  let s = 0; for (let t = 0; t < 6 * 3600; t++) s += C.stormRate(t + .5, 121, 6) / 3600; assert.ok(Math.abs(s - 121) < .01);
});
