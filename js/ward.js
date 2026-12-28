/* One page for one ward: ward.html#85. Every figure comes from the files in layers/; nothing is typed in here.
   layers/ward_figures.json is made by tools/ward_figures.py. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, V = (document.currentScript.src.match(/\?v=\w+/) || [''])[0], D = {}, NS = 'http://www.w3.org/2000/svg', rad = Math.PI / 180;
  function el(tag, cls) { var e = document.createElement(tag); if (cls) e.className = cls; [].slice.call(arguments, 2).forEach(function add(c) { if (Array.isArray(c)) c.forEach(add); else if (c != null && c !== false && c !== 0) e.append(c); }); return e; }
  function sv(tag, a, text) { var e = document.createElementNS(NS, tag); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); if (text != null) e.textContent = text; return e; }
  var fmt = function (n) { return Number(n).toLocaleString('en-IN'); }, km = function (v) { return v.toFixed(v >= 10 ? 1 : v >= 0.1 || v === 0 ? 2 : 3) + ' km²'; };
  var vol = function (m3) { return m3 >= 1e5 ? (m3 / 1e5).toFixed(1) + ' lakh m³' : fmt(Math.round(m3)) + ' m³'; };
  var FILES = { wards: 'wards.geojson', figures: 'ward_figures.json', areas: 'areas.geojson', homes: 'settlements.geojson', parks: 'parks.geojson', rivers: 'rivers.geojson', drains: 'drains.geojson', wells: 'tubewells.geojson', tanks: 'water_tanks.geojson', news: 'reported_places.geojson', city: 'city.geojson', rasters: 'rasters.json' };
  var DOT = { homes: ['Slum settlement', '#131a26'], news: ['Reported in news', '#7b2fbf'], wells: ['Tube well', '#0a7a70'], tanks: ['Water tank', '#2f78d0'] };

  /* ---------------------------------------------------------------- geometry */
  function polys(g) { return g.type === 'Polygon' ? [g.coordinates] : g.coordinates; }
  function hit(r, c) { var n = false; for (var i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > c[1] !== r[j][1] > c[1] && c[0] < (r[j][0] - r[i][0]) * (c[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) n = !n; return n; }
  function inside(f, c) { return polys(f.geometry).some(function (p) { return hit(p[0], c) && !p.slice(1).some(function (h) { return hit(h, c); }); }); }
  function my(lat) { return Math.log(Math.tan(Math.PI / 4 + lat * rad / 2)) / rad; }      // web mercator, in degrees of longitude
  function rings(g) { return g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [].concat.apply([], polys(g)); }
  function box(g) { var b = [1e9, 1e9, -1e9, -1e9]; rings(g).forEach(function (r) { r.forEach(function (c) { b = [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[0]), Math.max(b[3], c[1])]; }); }); return b; }

  /* ---------------------------------------------------------------- map: 118 x 96 units, one unit is one millimetre on paper */
  function drawMap(w, on, H) {
    var W = 118, P = 7, b = box(w.geometry), y0 = my(b[1]), y1 = my(b[3]), k = Math.min((W - 2 * P) / (b[2] - b[0]), (H - 2 * P) / (y1 - y0)), cx = (b[0] + b[2]) / 2, cy = (y0 + y1) / 2;
    var X = function (c) { return W / 2 + (c[0] - cx) * k; }, Y = function (c) { return H / 2 - (my(c[1]) - cy) * k; }, view = [cx - W / 2 / k, cy - H / 2 / k, cx + W / 2 / k, cy + H / 2 / k];
    var near = function (f) { var q = box(f.geometry); return q[0] < view[2] && q[2] > view[0] && my(q[1]) < view[3] && my(q[3]) > view[1]; };
    var path = function (g) { return rings(g).map(function (r) { return 'M' + r.map(function (c) { return X(c).toFixed(2) + ' ' + Y(c).toFixed(2); }).join('L') + (/Line/.test(g.type) ? '' : 'Z'); }).join(''); };
    var s = sv('svg', { style: 'height:' + H + 'mm', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Map of the ward' }), clip = sv('clipPath', { id: 'cut' }), defs = sv('defs', {}); clip.append(sv('path', { d: path(w.geometry), 'clip-rule': 'evenodd' })); defs.append(clip); s.append(defs);
    s.append(sv('path', { d: D.city.features.map(function (f) { return path(f.geometry); }).join(''), fill: '#fff' }));
    D.wards.features.forEach(function (f) { if (f !== w && near(f)) s.append(sv('path', { d: path(f.geometry), fill: 'none', stroke: '#c3ccd8', 'stroke-width': .25 })); });
    s.append(sv('path', { d: path(w.geometry), fill: '#fff' }));
    var pic = D.rasters.hecras, q = pic.bounds, i = D.pic, fx = function (lon) { return (lon - q[0]) / (q[2] - q[0]) * i.width; }, fy = function (m) { return (my(q[3]) - m) / (my(q[3]) - my(q[1])) * i.height; }, x0 = Math.max(0, Math.floor(fx(b[0]))), x1 = Math.min(i.width, Math.ceil(fx(b[2]))), t = Math.max(0, Math.floor(fy(y1))), u = Math.min(i.height, Math.ceil(fy(y0)));
    if (x1 > x0 && u > t) {      // only the part of the depth map under this ward goes into the page
      var c = document.createElement('canvas'); c.width = x1 - x0; c.height = u - t; c.getContext('2d').drawImage(i, x0, t, c.width, c.height, 0, 0, c.width, c.height);
      var lon = function (x) { return q[0] + x / i.width * (q[2] - q[0]); }, mer = function (y) { return my(q[3]) - y / i.height * (my(q[3]) - my(q[1])); };
      s.append(sv('image', { href: c.toDataURL(), x: W / 2 + (lon(x0) - cx) * k, y: H / 2 - (mer(t) - cy) * k, width: (lon(x1) - lon(x0)) * k, height: (mer(t) - mer(u)) * k, preserveAspectRatio: 'none', 'clip-path': 'url(#cut)' }));
    }
    D.parks.features.filter(near).forEach(function (f) { s.append(sv('path', { d: path(f.geometry), fill: '#12805c', 'fill-opacity': .28, stroke: '#0a5a40', 'stroke-width': .2 })); });
    D.rivers.features.filter(near).forEach(function (f) { s.append(sv('path', { d: path(f.geometry), fill: 'none', stroke: '#1c4f91', 'stroke-width': .28 })); });
    D.drains.features.filter(near).forEach(function (f) { s.append(sv('path', { d: path(f.geometry), fill: 'none', stroke: '#0f9488', 'stroke-width': .32 })); });
    D.areas.features.filter(near).forEach(function (f) { if (f.properties.group === 'built') s.append(sv('path', { d: path(f.geometry), fill: '#8a1c06', 'fill-opacity': .1, stroke: '#8a1c06', 'stroke-width': .45 })); });
    s.append(sv('path', { d: path(w.geometry), fill: 'none', stroke: '#131a26', 'stroke-width': .7, 'stroke-linejoin': 'round' }));
    // dots first, then as many names as fit without touching each other
    var taken = [], names = [], free = function (r) { return r[0] > 1 && r[1] > 1 && r[2] < W - 1 && r[3] < H - 1 && !taken.some(function (z) { return r[0] < z[2] && r[2] > z[0] && r[1] < z[3] && r[3] > z[1]; }); };
    ['tanks', 'wells', 'news', 'homes'].forEach(function (n) { on[n].forEach(function (f) { var c = f.geometry.coordinates, x = X(c), y = Y(c), r = n === 'homes' || n === 'news' ? 1.15 : .85; s.append(sv('circle', { cx: x, cy: y, r: r, fill: DOT[n][1], stroke: '#fff', 'stroke-width': .35 })); taken.push([x - r, y - r, x + r, y + r]); if (f.properties.name && (n === 'homes' || n === 'news')) names.unshift([f.properties.name, x, y, r]); }); });
    on.areas.forEach(function (f) { names.unshift([f.properties.name.split(',')[0], X([f.properties.lon, f.properties.lat]), Y([f.properties.lon, f.properties.lat]), 1.6]); });
    taken.push([0, H - 9, 34, H], [W - 9, 0, W, 11]);
    var label = function (t, x, y, r, cls) { var L = t.length * (cls ? 1.22 : 1.4), spot = [[x + r + .7, y + .95, 'start'], [x - r - .7, y + .95, 'end'], [x, y - r - .8, 'middle'], [x, y + r + 2.6, 'middle']].find(function (o) { var l = o[2] === 'start' ? o[0] : o[2] === 'end' ? o[0] - L : o[0] - L / 2, z = [l - .3, o[1] - 2.2, l + L + .3, o[1] + .7]; if (!free(z)) return false; taken.push(z); return true; }); if (spot) s.append(sv('text', Object.assign({ x: spot[0], y: spot[1], 'text-anchor': spot[2] }, cls ? { 'class': cls } : {}), t)); };
    names.forEach(function (n) { label(n[0], n[1], n[2], n[3]); });
    D.wards.features.forEach(function (f) { if (f === w || !near(f)) return; var q = box(f.geometry), at = [(Math.max(q[0], view[0]) + Math.min(q[2], view[2])) / 2, 0], m = (Math.max(my(q[1]), view[1]) + Math.min(my(q[3]), view[3])) / 2; at[1] = Math.atan(Math.exp(m * rad)) / rad * 2 - 90; var half = (f.properties.ward_name.length + 3) * .61 / k; if (inside(f, at) && ![-1, -.5, 0, .5, 1].some(function (d) { return inside(w, [at[0] + d * half, at[1]]); })) label(f.properties.ward_no + ' ' + f.properties.ward_name, X(at), Y(at), 0, 'nb'); });
    var mm = 111320 * Math.cos((b[1] + b[3]) / 2 * rad) / k, m = [50, 100, 200, 250, 500, 1000, 2000].filter(function (v) { return v / mm <= 28; }).pop() || 50, len = m / mm;
    s.append(sv('path', { d: 'M4 ' + (H - 4) + 'h' + len, stroke: '#131a26', 'stroke-width': .6 }), sv('text', { x: 4, y: H - 5.6, 'class': 'sc' }, m >= 1000 ? m / 1000 + ' km' : m + ' m'), sv('path', { d: 'M' + (W - 5) + ' 3l1.8 5-1.8-1.3-1.8 1.3z', fill: '#131a26' }), sv('text', { x: W - 5, y: 10.6, 'text-anchor': 'middle', 'class': 'sc' }, 'N'));
    return s;
  }

  /* ---------------------------------------------------------------- the page */
  function table(cls, head, rows) { return el('table', cls, head && el('thead', '', el('tr', '', head.map(function (h) { return el('th', '', h); }))), el('tbody', '', rows.filter(Boolean).map(function (r) { return el('tr', '', r.map(function (c, i) { return el(i ? 'td' : 'th', '', c); })); }))); }
  function part(title, note, t, n) { return el('section', n > 9 ? 'long' : '', el('h2', '', title, note && el('small', '', note)), t); }
  function build(no) {
    var w = D.wards.features.find(function (f) { return f.properties.ward_no === no; }), p = w.properties, x = D.figures.wards[no], pt = function (f) { return inside(w, f.geometry.coordinates); };
    var on = { homes: D.homes.features.filter(pt), news: D.news.features.filter(pt), wells: D.wells.features.filter(pt), tanks: D.tanks.features.filter(pt), parks: D.parks.features.filter(function (f) { return inside(w, [f.properties.lon, f.properties.lat]); }) };
    on.areas = D.areas.features.filter(function (f) { return f.properties.group === 'built' && f.properties.wards.split(', ').some(function (n) { return n.split(' ')[0] === no; }); });
    on.homes.sort(function (a, b) { return a.properties.above_stream - b.properties.above_stream; }); on.parks.sort(function (a, b) { return held(b) - held(a); });
    function held(f) { return Math.min(f.properties.hold, f.properties.arrives); }
    var share = function (v) { return [km(v), ' ', el('small', '', Math.round(v / p.km2 * 100) + '%')]; }, hold = on.parks.reduce(function (s, f) { return s + held(f); }, 0), has = function (a) { return a.length ? a.length : 'None'; };
    var paper = $('paper'); paper.className = 'paper';
    function fill(H) {
      paper.replaceChildren(
        el('header', 'wh', el('div', '', el('p', '', 'Ward ' + p.ward_no), el('h1', '', p.ward_name)), el('div', '', el('p', '', el('b', '', 'Dehradun water planning')), el('p', '', 'Integrated Urban Water Management'), el('p', '', new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })))),
        el('div', 'wtop', el('div', 'wmap', drawMap(w, on, H), key(on)),
          el('section', 'wfig', el('h2', '', 'Ward figures'), table('', null, [['Area in study boundary', km(p.km2)], ['Median elevation', p.elev + ' m'], ['Under 3 m above stream', share(Math.min(x.low[0], p.km2))], ['Buildings', fmt(p.buildings)], ['Roof area', km(p.roof_ha / 100)], ['Mapped storm drains', p.drain_km ? p.drain_km + ' km' : 'None'], ['Signal in 4 or more events', p.signal_ha ? km(p.signal_ha / 100) : 'None'], ['Reported in news', has(on.news)], ['Slum settlements', has(on.homes)], ['Parks and grounds', has(on.parks)], on.parks.length && ['Park storage, 138 mm storm', vol(hold)], ['Tube wells', has(on.wells)], ['Water tanks', has(on.tanks)]]))),
        el('div', 'wflood', part('Flood depth, HEC-RAS', 'area and share of ward', table('', ['Storm, 12 hours', '15 cm or more', '50 cm or more', '1 m or more'], [['2-year, 138 mm', 't2'], ['10-year, 191 mm', 't10'], ['25-year, 218 mm', 't25']].map(function (r) { return [r[0]].concat(x[r[1]].map(share)); })))),
        el('div', 'wlow',
          on.areas.length && part('Waterlogging areas', 'radar signal, whole area', table('', ['Place', 'Events of 8', 'Area'], on.areas.map(function (f) { return [f.properties.name, String(f.properties.events), km(f.properties.ha / 100)]; })), on.areas.length),
          on.homes.length && part('Slum settlements', 'height above stream', table('', null, on.homes.map(function (f) { return [f.properties.name, f.properties.above_stream.toFixed(1) + ' m']; })), on.homes.length),
          on.news.length && part('Reported in news', 'waterlogging', table('', null, on.news.map(function (f) { var d = f.properties.dates ? f.properties.dates.split('; ') : []; return [f.properties.name, d.length ? [String(d.length), ' ', el('small', '', 'latest ' + d[d.length - 1])] : 'Date not recorded']; })), on.news.length),
          on.parks.length && part('Parks and grounds', 'storage in a 138 mm storm', table('', null, on.parks.map(function (f) { return [f.properties.name, vol(held(f))]; })), on.parks.length),
          on.wells.length && part('Tube wells', 'discharge', table('', null, on.wells.map(function (f) { return [f.properties.name || 'Name not recorded', +f.properties.lpm ? fmt(f.properties.lpm) + ' litres/min' : 'Not recorded']; })), on.wells.length)),
        el('footer', 'wnote', el('p', '', 'Sources: HEC-RAS 6.6, 30 m cells, SRTM ground, CHIRPS rainfall. Sentinel-1 radar, 8 rain events, 2020 to 2025. Google Open Buildings V3. Wards, tube wells and storm drains: Dehradun Smart City GIS portal. Parks and water tanks: OpenStreetMap. Settlements: site visits; City Development Plan, 2007.'),
          el('p', '', 'Limits: flood depth is not calibrated and includes river beds. Radar signal is not field verified. Park storage assumes ground lowered by 30 cm. Only the part of the ward inside the study boundary is counted.')));
      tr.page(paper);
    }
    var low = function () { var n = paper.querySelector('.wnote').getBoundingClientRect(), a = paper.querySelector('.wlow').getBoundingClientRect(), b = paper.getBoundingClientRect(); return n.bottom > b.bottom - 8 || a.bottom > n.top - 4 || paper.scrollHeight > paper.clientHeight + 1 || paper.scrollWidth > paper.clientWidth + 1; };
    [130, 112, 96, 80].some(function (H) { paper.classList.toggle('tight', H === 80); fill(H); return !low(); }); paper.dataset.over = low() ? 1 : 0;      // the largest map that still leaves room for the lists
    document.title = tr('Ward ' + p.ward_no) + ', ' + p.ward_name + ' | ' + tr('Dehradun water planning'); $('pick').value = no;
  }
  function key(on) {
    var i = function (cls, c, t) { var k = el('i', cls); k.style.cssText = 'background:' + c + ';border-color:' + c; return el('span', '', k, t); }, C = D.rasters.hecras.classes;
    return el('div', 'wkey', C.map(function (c) { return i('sq', c.c, c.label); }), i('ol', '#1c4f91', 'River or stream'), i('ln', '#0f9488', 'Storm drain'), i('ol', '#8a1c06', 'Waterlogging area'), i('sq', '#a8d0c1', 'Park or ground'), Object.keys(DOT).map(function (k) { return on[k].length ? i('', DOT[k][1], DOT[k][0]) : null; }));
  }

  /* ---------------------------------------------------------------- start */
  function fit() { document.documentElement.style.setProperty('--fit', Math.min(1, (document.documentElement.clientWidth - 16) / 794)); }
  fit(); addEventListener('resize', fit);
  $('printBtn').onclick = function () { print(); };
  Promise.all(Object.keys(FILES).map(function (k) { return fetch('layers/' + FILES[k] + V).then(function (r) { if (!r.ok) throw new Error('Could not load ' + FILES[k]); return r.json(); }).then(function (j) { D[k] = j; }); })).then(function () {
    return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { D.pic = i; ok(); }; i.onerror = function () { no(new Error('Could not load the flood depth map')); }; i.src = 'layers/' + D.rasters.hecras.file + V; });
  }).then(function () { return document.fonts.ready; }).then(function () {
    var L = D.wards.features.filter(function (f) { return f.properties.km2 >= 0.01; }).map(function (f) { return f.properties; }).sort(function (a, b) { return a.ward_no - b.ward_no; });
    L.forEach(function (p) { $('pick').append(new Option(p.ward_no + '  ' + p.ward_name, p.ward_no)); });
    var go = function () { var n = decodeURIComponent(location.hash.slice(1)); build(L.some(function (p) { return p.ward_no === n; }) ? n : L[0].ward_no); };
    $('pick').onchange = function () { location.hash = this.value; }; addEventListener('hashchange', go); document.addEventListener('lang', go); go();
  }).catch(function (e) { $('paper').replaceChildren(el('p', '', e.message)); });
})();
