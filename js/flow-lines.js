/* Moving streaks that show where the simulated water goes. White: surface water, from the solver's own speed and
   direction. Green: water inside the mapped storm drains. Streak speed on screen rises with water speed; it is not to scale. */
(function (root) {
  'use strict';
  root.FlowLines = function (map, sim, net) {
    var W = sim.cols, H = sim.rows, N = W * H, cv = document.createElement('canvas'), cx = cv.getContext('2d'), U = new Float32Array(N), V = new Float32Array(N), wet = new Uint8Array(N), sx = new Float32Array(N), sy = new Float32Array(N), seen = new Uint32Array(N);
    var stamp = 1, live = [], here = [], dots = [], drops = [], lines = null, near = [], flow = null, on = false, moving = false, raf = 0, last = 0, calm = matchMedia('(prefers-reduced-motion: reduce)');
    cv.className = 'flowlines'; cv.setAttribute('aria-hidden', 'true'); map.getCanvas().after(cv);
    var M = maplibregl.MercatorCoordinate, q = sim.corners.map(function (c) { var m = M.fromLngLat(c); return [m.x, m.y]; });
    /* Finding a screen place on the 3D ground is slow, so it is done for every 8th cell and blended in between. Close up,
       the cells on screen are then placed exactly. */
    var B = 8, LW = Math.ceil(W / B) + 1, LN = LW * (Math.ceil(H / B) + 1), lx = new Float32Array(LN), ly = new Float32Array(LN), got = new Uint32Array(LN), rx = 0, ry = 0, exact = false, fresh = false;
    function place(c, r) { var u = c / W, v = r / H, at = [0, 1].map(function (j) { return q[0][j] * (1 - u) * (1 - v) + q[1][j] * u * (1 - v) + q[2][j] * u * v + q[3][j] * (1 - u) * v; }); return map.project(new M(at[0], at[1]).toLngLat()); }
    function rough(c, r) {
      var a = Math.floor(c / B), b = Math.floor(r / B), f = c / B - a, g = r / B - b, k = b * LW + a, n, m; if (a < 0 || b < 0 || a > LW - 2 || k + LW + 1 >= LN) { n = place(c, r); rx = n.x; ry = n.y; return; }
      for (n = 0; n < 4; n++) { m = k + (n & 1) + (n > 1 ? LW : 0); if (got[m] !== stamp) { got[m] = stamp; var p = place((a + (n & 1)) * B, (b + (n >> 1)) * B); lx[m] = p.x; ly[m] = p.y; } }
      rx = (lx[k] * (1 - f) + lx[k + 1] * f) * (1 - g) + (lx[k + LW] * (1 - f) + lx[k + LW + 1] * f) * g; ry = (ly[k] * (1 - f) + ly[k + 1] * f) * (1 - g) + (ly[k + LW] * (1 - f) + ly[k + LW + 1] * f) * g;
    }
    function spot(i) {                               // screen place of a cell centre, kept until the camera moves
      if (seen[i] === stamp) return; seen[i] = stamp; var c = i % W + 0.5, r = Math.floor(i / W) + 0.5;
      if (exact) { var p = place(c, r); sx[i] = p.x; sy[i] = p.y; } else { rough(c, r); sx[i] = rx; sy[i] = ry; }
    }
    function cell(ll) {                              // longitude and latitude to column and row
      var m = M.fromLngLat(ll), u = 0.5, v = 0.5, k, j, f, a, b, d; for (k = 0; k < 6; k++) { f = []; a = []; b = []; for (j = 0; j < 2; j++) { f[j] = (j ? m.y : m.x) - (q[0][j] * (1 - u) * (1 - v) + q[1][j] * u * (1 - v) + q[2][j] * u * v + q[3][j] * (1 - u) * v); a[j] = (q[1][j] - q[0][j]) * (1 - v) + (q[2][j] - q[3][j]) * v; b[j] = (q[3][j] - q[0][j]) * (1 - u) + (q[2][j] - q[1][j]) * u; } d = a[0] * b[1] - a[1] * b[0]; u += (f[0] * b[1] - f[1] * b[0]) / d; v += (a[0] * f[1] - a[1] * f[0]) / d; } return [u * W, v * H];
    }
    function mix(a, i, f, g) { return (a[i] * (1 - f) + a[i + 1] * f) * (1 - g) + (a[i + W] * (1 - f) + a[i + W + 1] * f) * g; }
    function size() { var c = map.getCanvas(), k = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (cv.width !== Math.round(w * k) || cv.height !== Math.round(h * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); cv.style.width = w + 'px'; cv.style.height = h + 'px'; } cx.setTransform(k, 0, 0, k, 0, 0); cv.w = w; cv.h = h; }
    function inside(x, y, m) { return x > -m && y > -m && x < cv.w + m && y < cv.h + m; }
    function prepare() {                             // drain lines: which line carries on from which, and the drain link under each point
      var link = {}, i; for (i = 0; i < net.links.length; i += 3) link[net.links[i]] = i / 3;
      lines = net.lines.map(function (l) { var prev = -1; return { p: l[0], g: l[0].map(cell), k: l[1].map(function (c) { if (c in link) prev = link[c]; return prev; }) }; });
      lines.forEach(function (a) { var e = a.p[a.p.length - 1], best = 6e-5; a.next = -1; lines.forEach(function (b, j) { var d = Math.hypot(b.p[0][0] - e[0], b.p[0][1] - e[1]); if (b !== a && d < best) { best = d; a.next = j; } }); });
    }
    function look() {                                // what is on screen now
      size(); exact = map.getZoom() > 14.6; here = live.filter(function (i) { if (exact && seen[i] !== stamp) { rough(i % W + 0.5, Math.floor(i / W) + 0.5); if (!inside(rx, ry, 150)) return false; } spot(i); return inside(sx[i], sy[i], 30); });
      near = []; if (flow) { if (!lines) prepare(); lines.forEach(function (l) {
        if (l.stamp !== stamp) { l.stamp = stamp; l.s = l.g.map(function (c) { rough(c[0], c[1]); return [rx, ry]; }); if (exact && l.s.some(function (p) { return inside(p[0], p[1], 150); })) l.s = l.p.map(function (c) { var p = map.project(c); return [p.x, p.y]; }); l.len = l.s.slice(1).map(function (b, i) { return Math.hypot(b[0] - l.s[i][0], b[1] - l.s[i][1]); }); l.all = l.len.reduce(function (t, x) { return t + x; }, 0); l.in = l.s.some(function (p) { return inside(p[0], p[1], 20); }); }
        if (l.in && l.k.some(function (k) { return k >= 0 && flow[0][k] > 0.002; })) near.push(l); }); }
    }
    function step(dt) {
      var far = Math.min(1, Math.max(0, (map.getZoom() - 11) / 3)), want = Math.min(90 + 330 * far, here.length * 2) | 0, i, d, bins = [[], [], []]; dots.length = Math.min(dots.length, want); while (dots.length < want) dots.push({ age: 9, life: 0 });
      for (i = 0; i < dots.length; i++) {
        d = dots[i]; d.age += dt;
        if (d.age > d.life) { var c = here[Math.random() * here.length | 0]; d.c = c % W + Math.random() - 0.5; d.r = Math.floor(c / W) + Math.random() - 0.5; d.age = 0; d.life = 0.7 + Math.random() * 1.6; d.x = null; }
        var a = Math.floor(d.c), b = Math.floor(d.r); if (a < 0 || b < 0 || a > W - 2 || b > H - 2) { d.age = 9; continue; }
        var k = b * W + a, f = d.c - a, g = d.r - b, u = mix(U, k, f, g), v = mix(V, k, f, g), s = Math.hypot(u, v); if (s < 0.02 || !wet[Math.round(d.r) * W + Math.round(d.c)]) { d.age = 9; continue; }
        spot(k); spot(k + 1); spot(k + W); spot(k + W + 1); var x = mix(sx, k, f, g), y = mix(sy, k, f, g);
        if (d.x !== null) bins[s < 0.3 ? 0 : s < 1 ? 1 : 2].push(d.x, d.y, x, y); d.x = x; d.y = y;
        var pc = Math.max(0.6, Math.hypot(sx[k + 1] - sx[k], sy[k + 1] - sy[k]) * 0.5 + Math.hypot(sx[k + W] - sx[k], sy[k + W] - sy[k]) * 0.5), go = (16 + 42 * Math.sqrt(s)) * dt / pc / s; d.c += u * go; d.r += v * go;
      }
      [['rgba(255,255,255,.26)', 1], ['rgba(255,255,255,.38)', 1.2], ['rgba(255,255,255,.52)', 1.4]].forEach(function (t, n) { stroke(bins[n], t[0], t[1] * (0.6 + 0.4 * far)); });
      var total = near.reduce(function (t, l) { return t + l.all; }, 0), seg = []; want = near.length ? Math.min(130, Math.max(Math.min(near.length, 24), total / (190 - 100 * far) | 0)) : 0; drops.length = Math.min(drops.length, want); while (drops.length < want) drops.push({ l: null });
      for (i = 0; i < drops.length; i++) {
        d = drops[i]; d.age += dt;
        if (!d.l || d.age > 2.4 || d.l.stamp !== stamp) { var z = Math.random() * total, n = 0; while (n < near.length - 1 && z > near[n].all) z -= near[n++].all; d.l = near[n]; d.at = z; d.age = Math.random() * 0.8; d.x = null; }
        if (d.at > d.l.all) { var nx = lines[d.l.next]; if (!nx || nx.stamp !== stamp) { d.l = null; continue; } d.at -= d.l.all; d.l = nx; }
        var m = 0, rest = d.at; while (m < d.l.len.length - 1 && rest > d.l.len[m]) rest -= d.l.len[m++];
        var link = d.l.k[m], Q = link < 0 ? 0 : flow[0][link]; if (Q <= 0.002) { d.l = null; continue; }
        var e = d.l.len[m] ? Math.min(1, rest / d.l.len[m]) : 0, X = d.l.s[m][0] + (d.l.s[m + 1][0] - d.l.s[m][0]) * e, Y = d.l.s[m][1] + (d.l.s[m + 1][1] - d.l.s[m][1]) * e; if (d.x !== null) seg.push(d.x, d.y, X, Y); d.x = X; d.y = Y; d.at += (16 + 42 * Math.sqrt(flow[1][link])) * dt;
      }
      stroke(seg, 'rgba(93,255,220,.55)', 1 + 0.7 * far);
    }
    function stroke(p, c, w) { if (!p.length) return; cx.strokeStyle = c; cx.lineWidth = w; cx.lineCap = 'round'; cx.beginPath(); for (var i = 0; i < p.length; i += 4) { cx.moveTo(p[i], p[i + 1]); cx.lineTo(p[i + 2], p[i + 3]); } cx.stroke(); }
    function wipe() { size(); cx.clearRect(0, 0, cv.w, cv.h); }
    function still() { wipe(); if (!on || moving) return; dots = []; drops = []; for (var i = 0; i < 24; i++) step(0.035); }
    function tick(now) {
      if (!on) return; raf = requestAnimationFrame(tick); if (moving || now - last < 30) return; var dt = Math.min(0.06, (now - last) / 1000); last = now;
      cx.globalCompositeOperation = 'destination-out'; cx.fillStyle = 'rgba(0,0,0,' + Math.min(0.5, dt * 3.4).toFixed(3) + ')'; cx.fillRect(0, 0, cv.w, cv.h); cx.globalCompositeOperation = 'source-over'; step(dt);
    }
    function settle() { moving = false; fresh = false; stamp++; dots = []; drops = []; if (!on) return; wipe(); look(); if (calm.matches) still(); }
    map.on('movestart', function () { moving = true; cx.clearRect(0, 0, cv.w || 0, cv.h || 0); }); map.on('moveend', settle); map.on('resize', settle);
    map.on('sourcedata', function (e) { if (e.sourceId === 'dem' && e.tile) fresh = true; }); map.on('idle', function () { if (on && !moving && fresh) { fresh = false; stamp++; look(); } });      // finer ground has loaded
    return {
      canvas: cv, look: function () { stamp++; look(); }, check: function () { var w = 0; stamp++; exact = false; live.forEach(function (i) { spot(i); var p = place(i % W + 0.5, Math.floor(i / W) + 0.5); if (inside(p.x, p.y, 0)) w = Math.max(w, Math.hypot(p.x - sx[i], p.y - sy[i])); }); stamp++; look(); return w; },      // the last two are for tests
      /* cells: grid index of each city cell; d: depth in mm; uv: packed speed; drain: [flow m3/s, speed m/s] of every link */
      set: function (cells, d, uv, drain) {
        U.fill(0); V.fill(0); wet.fill(0); live = []; var un = function (b) { return (b < 0 ? -6 : 6) * Math.pow(b / 127, 2); };
        for (var k = 0; k < cells.length; k++) { if (d[k] < 80) continue; var i = cells[k]; U[i] = un(uv[2 * k]); V[i] = un(uv[2 * k + 1]); if (d[k] < 150) continue; wet[i] = 1; if (Math.hypot(U[i], V[i]) > 0.02) live.push(i); }
        flow = drain; if (on && !moving) { look(); if (calm.matches) still(); }
      },
      show: function (v) { if (v === on) return; on = v; cv.hidden = !v; cancelAnimationFrame(raf); if (!v) return; settle(); if (!calm.matches) { last = performance.now(); raf = requestAnimationFrame(tick); } },
      count: function () { return [here.length, dots.length, near.length, drops.length]; },
      unpack: function (uv, k) { var a = uv[2 * k], b = uv[2 * k + 1]; return [(a < 0 ? -6 : 6) * Math.pow(a / 127, 2), (b < 0 ? -6 : 6) * Math.pow(b / 127, 2)]; }
    };
  };
})(window);
