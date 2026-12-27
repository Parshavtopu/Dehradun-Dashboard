/* Rain and faint clouds over the flood simulation. Their strength follows one number only: the storm's rainfall in mm/h at the
   time shown, the same series that drives the solver. 36 mm/h, the peak of the 25-year storm, gives the heaviest rain drawn. */
(function (root) {
  'use strict';
  root.Rain = function (map) {
    var TOP = 36, box = document.createElement('div'), sky = document.createElement('div'), cv = document.createElement('canvas'), cx = cv.getContext('2d');
    var w = 0, h = 0, left = 0, k = 0, want = 0, dark = null, raf = 0, last = 0, drops = [], dirty = false, calm = matchMedia('(prefers-reduced-motion: reduce)');
    box.className = 'rainfx'; box.setAttribute('aria-hidden', 'true'); box.hidden = true; sky.className = 'sky'; box.append(sky, cv); map.getCanvasContainer().append(box);
    var seed = 7, rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    function cloud(n) {                               // one soft cloud: grey puffs below, lighter puffs on top
      var c = document.createElement('canvas'), x = c.getContext('2d'), base = dark ? '92,104,124' : '92,108,132', top = dark ? '176,190,210' : '255,255,255', bumps = [], i; c.width = 440; c.height = 200; c.className = 'c' + n;
      var puff = function (px, py, r, t, a) { var g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(' + t + ',' + a + ')'); g.addColorStop(0.55, 'rgba(' + t + ',' + a * 0.6 + ')'); g.addColorStop(1, 'rgba(' + t + ',0)'); x.fillStyle = g; x.fillRect(px - r, py - r, 2 * r, 2 * r); };
      for (i = 0; i < 34; i++) { var u = rnd(), s = Math.sin(Math.PI * u); bumps.push([62 + u * 316, 138 - s * 70 * rnd(), 20 + 34 * s * (0.5 + 0.5 * rnd())]); }
      bumps.sort(function (a, b) { return a[1] - b[1]; }).forEach(function (b) { puff(b[0], b[1] + 5, b[2] * 1.25, base, dark ? 0.2 : 0.1); puff(b[0] - 4, b[1] - b[2] * 0.3, b[2] * 0.8, top, dark ? 0.1 : 0.2); });
      return c;
    }
    function paint(d) { if (d === dark) return; dark = d; seed = 7; sky.replaceChildren.apply(sky, [1, 2, 3, 4, 5, 6].map(cloud)); }
    function size() {
      var c = map.getCanvas(), s = Math.min(1.5, devicePixelRatio || 1); w = c.clientWidth; h = c.clientHeight; left = map.getPadding().left || 0; if (w - left < 200) left = 0;
      box.style.width = w + 'px'; box.style.height = h + 'px'; sky.style.left = left + 'px'; cv.width = Math.round((w - left) * s); cv.height = Math.round(h * s); cv.style.width = w - left + 'px'; cv.style.height = h + 'px'; cv.style.left = left + 'px'; cx.setTransform(s, 0, 0, s, 0, 0);
    }
    function fall(dt) {
      cx.clearRect(0, 0, w, h); dirty = false; var W = w - left, n = Math.round(k * Math.min(520, W * h / 1500)), i, d; while (drops.length < n) drops.push({ x: Math.random(), y: Math.random(), z: Math.random() }); if (!n) return;
      dirty = true; cx.strokeStyle = dark ? 'rgba(196,216,242,.34)' : 'rgba(44,74,116,.34)'; cx.lineWidth = 1; cx.beginPath();
      for (i = 0; i < n; i++) {
        d = drops[i]; var v = 0.75 + 0.6 * d.z, len = (9 + 9 * d.z) * (0.75 + 0.5 * k); d.y += v * dt * (0.85 + 0.5 * k); if (d.y > 1.05) { d.y = -0.05; d.x = Math.random(); }
        var x = d.x * (W + 60) - d.y * 40, y = d.y * h; cx.moveTo(x, y); cx.lineTo(x - len * 0.16, y + len);
      }
      cx.stroke();
    }
    function look() { sky.style.opacity = k < 0.005 ? 0 : (0.3 + 0.7 * Math.sqrt(k)).toFixed(3); box.classList.toggle('dry', k < 0.005); }
    function tick(now) {
      if (box.hidden) return; raf = requestAnimationFrame(tick); if (now - last < 32) return; var dt = Math.min(0.06, (now - last) / 1000); last = now;
      if (k !== want) { k += (want - k) * Math.min(1, dt * 5); if (Math.abs(k - want) < 0.004) k = want; look(); } if (k > 0 || dirty) fall(dt);
    }
    map.on('resize', function () { if (!box.hidden) size(); });
    return {
      box: box,
      /* on: shown at all; mm: rainfall at the time shown, mm/h; night: dark look */
      set: function (on, mm, night) {
        paint(!!night); want = Math.min(1, Math.max(0, mm || 0) / TOP);
        if (box.hidden === !on && on && (map.getPadding().left || 0) !== left && w - (map.getPadding().left || 0) >= 200) size();
        if (box.hidden === on) { box.hidden = !on; cancelAnimationFrame(raf); if (on) { size(); k = want; look(); last = performance.now(); if (!calm.matches) raf = requestAnimationFrame(tick); } }
        if (on && calm.matches) { k = want; look(); fall(0); }
      },
      now: function () { return [+k.toFixed(3), Math.round(k * Math.min(520, (w - left) * h / 1500))]; }
    };
  };
})(window);
