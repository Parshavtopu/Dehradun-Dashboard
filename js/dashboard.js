(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, L = 'layers/', V = (document.currentScript.src.match(/\?v=\w+/) || [''])[0];      // V: the version from tools/stamp.py, so old and new files are never mixed
  /* el('p.small', {onclick: f}, 'text', child): text is always set as text, never as HTML */
  function el(tag, attrs) {
    var p = tag.split('.'), e = document.createElement(p[0] || 'div'), kids = [].slice.call(arguments, 2);
    if (p[1]) e.className = p.slice(1).join(' ');
    Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (v == null || v === false) return; if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else if (k === 'style') e.style.cssText = v; else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v); });
    kids.forEach(function add(c) { if (Array.isArray(c)) c.forEach(add); else if (c != null && c !== false) e.append(c); }); return e;
  }
  var fmt = function (n) { return Number(n).toLocaleString('en-IN'); };
  var dist = function (m) { return m >= 1000 ? (m / 1000).toFixed(1) + ' km' : fmt(m) + ' m'; };
  var hm = function (s) { var m = Math.round(s / 60); return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min'; };
  var got = 0;
  function load(u, i, all) { return fetch(L + u + V).then(function (r) { if (!r.ok) throw new Error('Could not load ' + u); return r.json(); }).then(function (j) { if (all) meter('Loading map data', ++got / all.length); return j; }); }
  function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem('ddn.' + k)); localStorage.setItem('ddn.' + k, JSON.stringify(v)); } catch (e) { return null; } }

  var S = { tab: 'water', others: false, open: null, pics: {}, base: 'relief', src: '', fade: {}, fold: { risk: 0, city: 1 }, dock: store('side') === 1, dark: store('look') === 'dark', on: { streams: 1, areas: 1, buildings: 1, roads: 1 }, list: store('list') || [], sim: null, view: 'now', t: 0, storm: 'two', rain: 138, hours: 12, runoff: 70, drain: 0.6, flow: true, part: 'parks', harvest: 25, all: false, sky: true, det: '' };
  var D = {}, map, pins = [], popup, flowing, raining, NONE = { type: 'FeatureCollection', features: [] };

  /* ------------------------------------------------------------ what can be shown */
  var PICTURES = [['frequency', 'Waterlogging signal'], ['height', 'Height above stream'], ['gather', 'Wetness index'], ['slope', 'Slope'], ['elevation', 'Elevation'], ['buildings_share', 'Building cover'], ['landcover', 'Land cover'], ['recharge', 'Recharge screening'], ['hecras', 'HEC-RAS flood depth'], ['none', 'None']];
  var THINGS = { streams: ['Rivers and streams', '#2f78d0'], areas: ['Waterlogging areas', '#8a1c06'], parks: ['Parks and grounds', '#12805c'], tubewells: ['Tube wells', '#0a7a70', 'tubewells'], tanks: ['Water tanks', '#14467c', 'water_tanks'], drains: ['Storm drains', '#0f9488', 'drains'], reported: ['Reported in news', '#5b2a86', 'reported_places'], buildings: ['Buildings', '#7c889a'], wards: ['Wards', '#4a5b73', 'wards'], roads: ['Main roads', '#8a6d3b', 'main_roads'], sensors: ['Environment sensors', '#b8326b', 'sensors'], fire: ['Fire station', '#c62828', 'fire_station'], buses: ['Bus stops', '#6b5b00', 'bus_stops'], bins: ['Waste containers', '#5d6b7a', 'waste_bins'] };
  /* On the dark look the scales are turned round, so that the class that matters most is still the one that stands out. */
  var NIGHT = { frequency: ['#5b3420', '#a8501c', '#f08a2c', '#ffdf9e'], height: ['#d6efff', '#7cc0f5', '#3f82c4', '#27517f', '#1b3350'], gather: ['#17302f', '#1f5552', '#2f857d', '#5fc0b2', '#c4f3e8'], elevation: ['#33261a', '#5c432b', '#8f6b43', '#c49e6c', '#f3e2c4'], slope: ['#2b2233', '#513566', '#7d4f9c', '#b183cf', '#ecd3fa'], buildings_share: ['#23282f', '#3b4552', '#647184', '#9fadbf', '#e6ecf4'], recharge: ['#3ddc97', '#258060', '#3a4150', '#a37a4c', '#3f8ff0'] };
  var NIGHTLINE = { streams: '#35789f', areas: '#ffffff', parks: '#3ddc97', tubewells: '#35d0bd', tanks: '#8fc1ff', drains: '#2fd0c0', reported: '#c79bff', wards: '#c4c4c6', roads: '#f2f2f2', sensors: '#ff78ad', fire: '#ff6b6b', buses: '#d7c24a', bins: '#9fb0c4' };
  function dim() { return S.dark; }
  function hue(k) { return dim() && NIGHTLINE[k] || THINGS[k][1]; }
  function classes(k) { var n = 0; return D.rasters[k].classes.map(function (c) { return c.c ? Object.assign({}, c, { c: dim() && NIGHT[k] ? NIGHT[k][n++] : c.c }) : c; }); }
  var tinted = {};
  function tint(k) {              // redraws a class picture in the colours of the current look; hecras keeps the depth colours of the simulation
    var want = dim(); if (!NIGHT[k] || !!tinted[k] === want) return; tinted[k] = want; var b = D.rasters[k], src = map.getSource('p_' + k); if (!want) { src.updateImage({ url: L + b.file + V }); return; }
    if (b.night) { src.updateImage({ url: b.night }); return; }
    var im = new Image(); im.onload = function () {
      var c = el('canvas', { width: im.width, height: im.height }), x = c.getContext('2d'), rgb = function (h) { return parseInt(h.slice(5, 7) + h.slice(3, 5) + h.slice(1, 3), 16) | 0xff000000; }, map2 = new Map(); x.drawImage(im, 0, 0); var q = x.getImageData(0, 0, c.width, c.height), u = new Uint32Array(q.data.buffer);
      b.classes.filter(function (a) { return a.c; }).forEach(function (a, i) { map2.set(rgb(a.c), rgb(NIGHT[k][i])); }); for (var i = 0; i < u.length; i++) if (u[i]) { var t = map2.get(u[i] | 0); if (t !== undefined) u[i] = t >>> 0; }
      x.putImageData(q, 0, 0); c.toBlob(function (f) { b.night = URL.createObjectURL(f); if (tinted[k]) src.updateImage({ url: b.night }); });
    }; im.src = L + b.file + V;
  }
  var GROUPS = [['water', 'Water', ['streams', 'drains', 'tubewells', 'tanks']], ['risk', 'Waterlogging', ['areas', 'reported']], ['city', 'City', ['buildings', 'parks', 'wards', 'roads', 'fire', 'buses', 'bins', 'sensors']]];
  /* what each layer shows and where it comes from, as on the data sources page */
  var ABOUT = {
    frequency: ['How many of 8 heavy rains were followed by darker radar ground.', 'Sentinel-1, July 2020 to August 2025'], height: ['Metres above the stream that each cell drains to.', 'SRTM ground height'],
    gather: ['Land draining to a cell compared with its slope.', 'SRTM ground height'], slope: ['Steepness of the ground.', 'SRTM ground height'], elevation: ['Height above sea level.', 'SRTM, February 2000'],
    buildings_share: ['Share of each cell under building outlines.', 'Google Open Buildings V3'], landcover: ['Built-up, trees, cropland, grass and others.', 'LC_class file, year not recorded'],
    recharge: ['Five classes from slope, building share, land cover and distance to a stream.', 'Made for this site, no soil test'], hecras: ['Largest water depth of the storm.', 'HEC-RAS 6.6, 30 m cells, uncalibrated'],
    streams: ['6 river and 20 stream outlines.', 'Smart City'], drains: ['834 mapped pieces. Width and depth are not recorded.', 'Smart City'], tubewells: ['182 tube wells.', 'Smart City (SCADA)'], tanks: ['33 water tanks. Capacity is not recorded.', 'OpenStreetMap, Overture Maps'],
    areas: ['12 built-up areas ranked, 7 river beds or open land apart.', 'Waterlogging signal, 4 or more of 8 rains'], reported: ['34 places, 24 with dated reports.', 'News reports, 2020 to 2026'],
    buildings: ['2,00,846 outlines, seen from zoom 14. Drawn 6 m tall in 3D, heights are not measured.', 'Google Open Buildings V3'], parks: ['49 parks and grounds of 1,000 m² or more.', 'OpenStreetMap, Overture Maps'], wards: ['Present-day wards, 86 whole or in part.', 'Smart City'], roads: ['Main roads only.', 'Drawn by hand for the research'],
    fire: ['1 fire station.', 'Smart City'], buses: ['65 bus stops.', 'Smart City'], bins: ['81 waste containers.', 'Smart City'], sensors: ['39 sensors.', 'Smart City'],
    water: ['Simulated depth at the time shown.', '2D surface flow, 30 m grid, uncalibrated'], flow: ['Direction of the simulated water, on the surface and in storm drains. Speed is not to scale.', 'Flood simulation'], sky: ['Strength follows the rainfall of the storm at the time shown.', 'Storm rainfall, mm/h']
  };
  var UNIT = { frequency: 'Rain events with signal, of 8', height: 'Metres', gather: 'Topographic wetness index', slope: 'Degrees', elevation: 'Metres above sea level', buildings_share: 'Share of cell', landcover: 'Class', recharge: 'Class' };
  /* line icons, 24 px grid */
  var IC = { north: 'M12 3l5 17-5-4-5 4z', aim: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 3v4M12 17v4M3 12h4M17 12h4', minus: 'M5 12h14', out: 'M7 17L17 7M9 7h8v8', chev: 'M6 9l6 6 6-6', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400', moon: 'M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z', ruler: 'M3 16L16 3l5 5L8 21zM7 12l2.5 2.5M10 9l1.500 1.500M13 6l2.500 2.500', full: 'M9 4H4v5M4 4l6 6M15 20h5v-5M20 20l-6-6', reset: 'M4 12a8 8 0 1 0 2.500-5.800M4 4v4.500h4.500', left: 'M4 4v16M20 12H9M13 7l-5 5 5 5', x: 'M6 6l12 12M18 6L6 18', image: 'M4 5h16v14H4zM4 16l5-5 4 4 2.500-2.500L20 16M15.500 8.500v.2',  drop: 'M12 3s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3z', homes: 'M3 11l6-5 6 5v8H3zM15 9.5l2-1.5 4 3.5V19h-6M7.5 19v-4h3v4', rain: 'M7 15a4 4 0 0 1-.5-8A5.5 5.5 0 0 1 17 6.5 4.3 4.3 0 0 1 17.5 15M8 18l-1 3M12.5 17l-1 3M17 18l-1 3', wave: 'M2 8c2.5-2.5 4.5-2.5 7 0s4.500 2.500 7 0 4-2.300 6-.5M2 13c2.500-2.500 4.500-2.500 7 0s4.500 2.500 7 0 4-2.300 6-.5M2 18c2.500-2.500 4.500-2.500 7 0s4.500 2.500 7 0 4-2.300 6-.5', save: 'M6 3h12v18l-6-4.500L6 21z', layers: 'M12 3l9 5-9 5-9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5', sat: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18', fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', back: 'M15 5l-7 7 7 7', plus: 'M12 5v14M5 12h14', check: 'M5 12.500l4.500 4.500L19 7.500', print: 'M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z', down: 'M12 3v12M7 11l5 5 5-5M4 20h16', pin: 'M12 21s7-6.500 7-11.500a7 7 0 0 0-14 0C5 14.500 12 21 12 21zM12 7.500a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600z', bin: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.500 9.500a2.600 2.600 0 1 1 3.700 2.400c-.8.4-1.200.9-1.200 1.800M12 16.800v.2', info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5.500M12 7.600v.2' };
  function icon(n) { var e = el('span.ic', { 'aria-hidden': 'true' }); e.innerHTML = '<svg viewBox="0 0 24 24"><path d="' + IC[n] + '"/></svg>'; return e; }   // fixed drawings only
  var DEPTH = [[0.15, [126, 200, 255]], [0.5, [64, 150, 255]], [1, [36, 92, 245]], [2, [56, 40, 214]], [3.5, [104, 22, 190]]];      // water depth in metres and its colour; stronger blues on the white look
  var DEEP = { night: DEPTH.map(function (d) { return d[1]; }), day: [[58, 146, 240], [24, 104, 226], [28, 62, 196], [60, 28, 170], [104, 14, 150]] };
  function hues() { DEPTH.forEach(function (d, i) { d[1] = DEEP[S.dark ? 'night' : 'day'][i]; }); }

  /* ------------------------------------------------------------ map */
  var esri = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  var KEY = String(window.CARTO_KEY || '').trim();      // from js/map-key.js; without it the street map is OpenStreetMap's
  function carto(k) { return ['a', 'b', 'c'].map(function (s) { return 'https://' + s + '.basemaps.cartocdn.com/' + k + '/{z}/{x}/{y}@2x.png?key=' + encodeURIComponent(KEY); }); }
  var CREDIT = '© OpenStreetMap contributors' + (KEY ? ' © CARTO' : '');
  var BOX = [77.7, 30.05, 78.4, 30.65];      // the land the background tiles cover; the map stays inside it
  function startMap() {
    maplibregl.addProtocol('pmtiles', new pmtiles.Protocol().tile);
    var here = new URL('.', location.href).href, osm = CREDIT, streets = function (k) { return KEY ? raster(carto(k), osm) : raster('https://tile.openstreetmap.org/{z}/{x}/{y}.png', osm); };
    var raster = function (t, a, z) { return { type: 'raster', tiles: [].concat(t), tileSize: 256, attribution: a, maxzoom: z || 19 }; };
    var src = { light: streets('light_all'), dark: streets('dark_all'), sat: raster(esri, 'Imagery © Esri, Maxar, Earthstar Geographics', 18),
      land: { type: 'raster', tiles: [here + L + 'land/{z}/{x}/{y}.jpg'], tileSize: 512, minzoom: 8, maxzoom: 13, bounds: BOX, attribution: 'Contains modified Copernicus Sentinel data 2025' },
      landlight: { type: 'raster', tiles: [here + L + 'landlight/{z}/{x}/{y}.jpg'], tileSize: 512, minzoom: 8, maxzoom: 13, bounds: BOX, attribution: 'Contains modified Copernicus Sentinel data 2025' },
      dem: { type: 'raster-dem', tiles: [here + L + 'terrain/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, minzoom: 9, maxzoom: 12, bounds: BOX },
      buildings: { type: 'vector', url: 'pmtiles://' + here + L + 'buildings.pmtiles' + V, attribution: 'Buildings: Google Open Buildings V3' },
      city: { type: 'geojson', data: D.city }, outside: { type: 'geojson', data: L + 'outside.geojson' + V }, streams: { type: 'geojson', data: D.rivers }, areas: { type: 'geojson', data: D.areas }, homes: { type: 'geojson', data: D.homes }, parks: { type: 'geojson', data: D.parks } };
    var names = [], ly = [{ id: 'bg', type: 'background', paint: { 'background-color': '#f7f8fa' } }, { id: 'light', type: 'raster', source: 'light', paint: KEY ? {} : { 'raster-saturation': -0.75, 'raster-contrast': -0.15, 'raster-brightness-min': 0.12 } }, { id: 'dark', type: 'raster', source: 'dark', layout: { visibility: 'none' }, paint: KEY ? {} : { 'raster-saturation': -1, 'raster-brightness-min': 0.72, 'raster-brightness-max': 0.07, 'raster-opacity': 0.75 } }, { id: 'sat', type: 'raster', source: 'sat', layout: { visibility: 'none' } },
      { id: 'land', type: 'raster', source: 'land', layout: { visibility: 'none' }, paint: { 'raster-contrast': 0.1, 'raster-saturation': ['interpolate', ['linear'], ['zoom'], 12.5, 0, 14.5, -0.45], 'raster-opacity': 1 } }, { id: 'landlight', type: 'raster', source: 'landlight', layout: { visibility: 'none' } }, { id: 'relief', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#3b4a63', 'hillshade-highlight-color': '#ffffff' } }];
    if (KEY) ['light', 'dark'].forEach(function (k) { src[k + 'names'] = raster(carto(k + '_only_labels'), osm); names.push({ id: k + 'names', type: 'raster', source: k + 'names', layout: { visibility: 'none' } }); });      // place names over the terrain map
    Object.keys(D.rasters).forEach(function (k) { var b = D.rasters[k].bounds; src['p_' + k] = { type: 'image', url: L + D.rasters[k].file + V, coordinates: [[b[0], b[3]], [b[2], b[3]], [b[2], b[1]], [b[0], b[1]]] }; ly.push({ id: 'p_' + k, type: 'raster', source: 'p_' + k, layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.7, 'raster-resampling': /^hecras/.test(k) ? 'linear' : 'nearest', 'raster-fade-duration': 0 } }); });
    ly.push.apply(ly, names); ly.push({ id: 'bldflat', type: 'fill', source: 'buildings', 'source-layer': 'buildings', minzoom: 14, paint: { 'fill-color': '#7c889a', 'fill-opacity': 0.45 } },
      { id: 'riverfill', type: 'fill', source: 'streams', paint: { 'fill-color': '#2f78d0', 'fill-opacity': 0.75 } }, { id: 'streams', type: 'line', source: 'streams', layout: { 'line-join': 'round' }, paint: { 'line-color': '#2f78d0', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.8, 14, 1.4] } },
      { id: 'outside', type: 'fill', source: 'outside', paint: { 'fill-color': '#f7f8fa', 'fill-opacity': 0.6 } },
      { id: 'city', type: 'line', source: 'city', paint: { 'line-color': '#12233d', 'line-width': 2 } },
      { id: 'parkfill', type: 'fill', source: 'parks', paint: { 'fill-color': '#12805c', 'fill-opacity': 0.45 } }, { id: 'parks', type: 'line', source: 'parks', paint: { 'line-color': '#0a5a40', 'line-width': 1.8 } },
      { id: 'areafill', type: 'fill', source: 'areas', filter: ['!=', ['get', 'group'], 'dropped'], paint: { 'fill-color': '#8a1c06', 'fill-opacity': 0.12 } },
      { id: 'areas', type: 'line', source: 'areas', filter: ['!=', ['get', 'group'], 'dropped'], paint: { 'line-color': '#8a1c06', 'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 0.7, 14, 2.5] } },
      { id: 'bld3d', type: 'fill-extrusion', source: 'buildings', 'source-layer': 'buildings', minzoom: 13, layout: { visibility: 'none' }, paint: { 'fill-extrusion-height': 6, 'fill-extrusion-color': ['case', ['boolean', ['feature-state', 'wet'], false], '#ff9d4d', '#c9ced6'], 'fill-extrusion-opacity': 0.96 } });
    map = new maplibregl.Map({ container: 'map', style: { version: 8, sources: src, layers: ly }, bounds: D.box, fitBoundsOptions: { padding: innerWidth < 861 ? { top: 20, bottom: 52, left: 12, right: 12 } : { top: 100, bottom: 44, left: inset().l + 30, right: inset().r + 262 } }, maxPitch: 75, minZoom: 8.5, maxZoom: 18.5, maxBounds: [[BOX[0], BOX[1]], [BOX[2], BOX[3]]], attributionControl: { compact: true } });
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 80 }), 'bottom-left');
    var tool = function (id, ic, t, go) { return el('button', { type: 'button', id: id, title: t, 'aria-label': t, onclick: go }, icon(ic)); }, north = tool('northBtn', 'north', 'Turn north up', function () { map.resetNorthPitch(); });
    $('zoomer').append(tool('inBtn', 'plus', 'Zoom in', function () { map.zoomIn(); }), tool('homeBtn', 'aim', 'Full extent', home), tool('outBtn', 'minus', 'Zoom out', function () { map.zoomOut(); }));
    $('mapTools').append(tool('layPill', 'layers', 'Layers', function () { dock(!S.dock); }), tool('ruleBtn', 'ruler', 'Measure', function () { measure(!S.rule); }), north, tool('fullBtn', 'full', 'Full screen', function () { if (document.fullscreenElement) document.exitFullscreen(); else $('app').requestFullscreen(); }), tool('imgBtn', 'image', 'Download map image', picturePNG)); dock(S.dock);
    map.on('rotate', function () { north.firstChild.style.transform = 'rotate(' + -map.getBearing() + 'deg)'; });
    setTimeout(function () { var a = document.querySelector('.maplibregl-ctrl-attrib'); if (a) { a.classList.remove('maplibregl-compact-show'); a.removeAttribute('open'); } }, 5000);
    var xy = el('div.maplibregl-ctrl.coords', { id: 'coords', hidden: true }); map.addControl({ onAdd: function () { return xy; }, onRemove: function () { xy.remove(); } }, 'bottom-left');
    map.on('mousemove', function (e) { xy.hidden = false; xy.textContent = e.lngLat.lat.toFixed(5) + '° N, ' + e.lngLat.lng.toFixed(5) + '° E'; }); map.on('mouseout', function () { xy.hidden = true; });
    var pan = function (dz, north) { return function () { S.full = false; move('easeTo', { zoom: Math.max(8.5, Math.min(18.5, map.getZoom() + dz)), pitch: north ? 0 : map.getPitch(), bearing: north ? 0 : map.getBearing(), duration: 300 }); return map; }; };
    map.zoomIn = pan(1); map.zoomOut = pan(-1); map.resetNorthPitch = pan(0, true);      // the + - and compass buttons
    map.on('error', function () { /* a missing background tile must not stop the work: the relief shows instead */ });
    var gone = 0, stuck = function () { document.dispatchEvent(new CustomEvent('stuck')); };      // the browser can take the graphics card away; it usually gives it back at once
    map.on('webglcontextlost', function () { clearTimeout(gone); gone = setTimeout(stuck, 5000); }); map.on('webglcontextrestored', function () { clearTimeout(gone); });
    map.on('style.load', function () { S.ready = true; canvasLayer(); map.addSource('pick', { type: 'geojson', data: NONE }); map.addLayer({ id: 'pick', type: 'line', source: 'pick', paint: { 'line-color': '#e08a00', 'line-width': 3 } }); wardHover(); refresh(); });
    S.full = true; map.on('movestart', function (e) { if (e.originalEvent) S.full = false; }); map.on('click', clicked); var at = document.querySelector('.maplibregl-ctrl-attrib'); var asked = false, fold = function () { if (at && !asked) { at.classList.remove('maplibregl-compact-show'); at.removeAttribute('open'); } }; fold(); if (at) { at.addEventListener('click', function () { asked = true; }, true); new MutationObserver(function () { if (!asked && at.classList.contains('maplibregl-compact-show')) fold(); }).observe(at, { attributes: true, attributeFilter: ['class', 'open'] }); } map.on('moveend', markSoon); map.on('sourcedata', function (e) { if (e.sourceId === 'buildings') markSoon(); }); ['pointerdown', 'wheel'].forEach(function (k) { map.getCanvasContainer().addEventListener(k, function () { cancelAnimationFrame(flight); S.flying = false; }, { passive: true }); }); map.on('idle', function () { if (due) { due = false; markWet(); } });
    ['areafill', 'parkfill'].forEach(function (k) { map.on('mouseenter', k, function () { map.getCanvas().style.cursor = 'pointer'; }); map.on('mouseleave', k, function () { map.getCanvas().style.cursor = ''; }); });
  }
  function show(id, on) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); }
  /* how much of the map the floating panels cover */
  function inset() { var c = getComputedStyle($('app')), v = function (k) { return parseFloat(c.getPropertyValue(k)) || 0; }; return { l: v('--l'), r: v('--r'), t: innerWidth < 861 ? 0 : S.tab === 'flood' ? 60 : 150 }; }
  function foot() { return Math.max.apply(null, ['player', 'progress'].map(function (k) { return $(k).hidden ? 0 : $(k).offsetHeight; })); }
  function keyRoom() { var b = $('legend'), i = inset(); return innerWidth >= 861 && !b.hidden && !b.classList.contains('shut') && innerWidth - i.l - i.r > 600 ? 232 : 0; }      // room for the key beside the city
  function frame() { var i = inset(), low = foot(); i.r += keyRoom(); if (low) low = (S.tab === 'flood' && innerWidth >= 861 ? Math.max(low, 180) : low) + 12; var p = map.getPadding(); if (p.bottom !== low || p.left !== i.l || p.right !== i.r || p.top !== i.t) map.setPadding({ top: i.t, left: i.l, right: i.r, bottom: low }); }
  function home() {
    var flood = S.tab === 'flood', small = innerWidth < 861, side = small ? 12 : 30;
    var pad = { top: small ? 20 : 6, left: side, right: side, bottom: small ? flood ? 34 : 52 : side };
    map.resize(); var c = map.cameraForBounds(D.box, { padding: pad, bearing: 0 });
    if (c) move('easeTo', { center: c.center, zoom: c.zoom, pitch: flood ? 20 : 0, bearing: 0, duration: 800 }); S.full = true;
  }

  function thing(k) {              // optional point and line layers are fetched the first time they are switched on
    var t = THINGS[k]; if (!t[2] || map.getSource('t_' + k)) return;
    map.addSource('t_' + k, { type: 'geojson', data: L + t[2] + '.geojson' + V });
    var line = { drains: 1.6, wards: 1.2, roads: 1.4 }[k];
    if (line) map.addLayer({ id: 't_' + k, type: 'line', source: 't_' + k, paint: { 'line-color': t[1], 'line-width': line, 'line-opacity': k === 'roads' ? S.tab === 'flood' ? 0.35 : 0.85 : 1 } }, 'bld3d');
    else map.addLayer({ id: 't_' + k, type: 'circle', source: 't_' + k, paint: { 'circle-color': t[1], 'circle-radius': k === 'fire' ? 8 : k === 'reported' ? 6 : 4.5, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
  }
  function refresh() {
    var flood = S.tab === 'flood', dark = dim(); document.body.classList.toggle('dark', dark); thumb(); if (!S.ready) return;
     $('app').classList.toggle('flood', flood && !!S.sim);
    var set = function (id, k, v) { map.setPaintProperty(id, k, v); }; set('bg', 'background-color', dark ? '#0c0c0d' : '#f7f8fa'); set('outside', 'fill-color', dark ? '#0c0c0d' : '#f7f8fa');
    set('city', 'line-color', S.base === 'sat' || dark ? '#ffffff' : '#12233d'); set('relief', 'hillshade-exaggeration', dark ? 0.6 : 0.4);
    set('relief', 'hillshade-highlight-color', dark ? '#a9a9ab' : '#ffffff'); set('relief', 'hillshade-shadow-color', dark ? '#000000' : '#4a5a72'); set('relief', 'hillshade-accent-color', dark ? '#1a1a1b' : '#8796ab');
    set('outside', 'fill-opacity', S.base === 'relief' ? 0.1 : 0.6); set('city', 'line-dasharray', S.base === 'relief' ? [3, 1.6] : [1, 0]); set('city', 'line-width', S.base === 'relief' ? 1.6 : 2); show('land', dark && S.base === 'relief'); show('landlight', !dark && S.base === 'relief'); if (map.getLayer('t_roads')) set('t_roads', 'line-opacity', flood ? 0.35 : 0.85); set('streams', 'line-color', hue('streams')); set('riverfill', 'fill-color', hue('streams')); set('areas', 'line-color', hue('areas')); set('areafill', 'fill-color', hue('areas')); set('parkfill', 'fill-color', hue('parks')); set('parks', 'line-color', dark ? '#8df0c4' : '#0a5a40'); set('bldflat', 'fill-color', dark ? '#93a3ba' : '#7c889a');
    show('light', S.base === 'street' && !dark); show('dark', S.base === 'street' && dark); show('sat', S.base === 'sat'); show('lightnames', S.base === 'relief' && !dark); show('darknames', S.base === 'relief' && dark); show('relief', S.base !== 'sat');
    var parks = !flood && (S.on.parks || S.tab === 'save' && S.part === 'parks'); show('parks', parks); show('parkfill', parks);
    Object.keys(D.rasters).forEach(function (k) { var on = !flood && picture() === k; if (on) tint(k); show('p_' + k, on); });
    ['streams', 'riverfill'].forEach(function (k) { show(k, S.on.streams && !(flood && S.sim)); }); show('areas', S.on.areas && !flood); show('areafill', S.on.areas && !flood);
    Object.keys(THINGS).forEach(function (k) { if (!THINGS[k][2]) return; if (S.on[k]) thing(k); show('t_' + k, !!S.on[k]); var l = map.getLayer('t_' + k); if (l) set('t_' + k, l.type + '-color', hue(k)); });
    show('bldflat', !flood && (S.on.buildings || S.tab === 'save' && S.part === 'roofs')); show('bld3d', flood && !!S.on.buildings); show('water', flood && !!S.sim); show('t_reported', !!S.on.reported);
    if (!flood !== !S.was3d) { S.was3d = flood; map.setTerrain(flood ? { source: 'dem', exaggeration: 1 } : null); if (flood) lighten(); move('easeTo', { pitch: flood ? map.getZoom() > 13 ? 55 : 20 : 0, bearing: 0, duration: 800 }); }
    $('player').hidden = !(flood && S.sim && !S.busy); frame();
    if (flowing) flowing.show(flood && !!S.sim && S.flow); wet(); Object.keys(S.fade).forEach(fade); makePins(); legend(); drawer(); count(); names();
  }
  function rainNow() { var m = S.sim, i = m ? Math.min(Math.floor(S.t), m.frames.length - 1) : -1, a = m && m.frames[i], b = m && m.frames[i + 1] || a; return a ? a.rain + (b.rain - a.rain) * (S.t - i) : 0; }
  function wet() { if (raining) raining.set(S.tab === 'flood' && !!S.sim && S.sky && S.view !== 'max', rainNow(), dim()); }
  function names() { var k = S.tab === 'flood' ? S.sim ? 'Water depth' : 'Layers' : PICTURES.find(function (p) { return p[0] === surface(); })[1]; $('layName').textContent = k === 'None' ? 'Layers' : k; $('baseName').textContent = { street: 'Street', sat: 'Satellite', relief: 'Terrain' }[S.base]; }
  function count() { $('count').textContent = S.list.length; $('count').classList.toggle('zero', !S.list.length); }
  function view() { return S.tab === 'save' ? S.part : S.tab === 'homes' ? 'homes' : 'water'; }      // each section remembers its own surface
  // The HEC-RAS surface holds one picture per storm; S.hec is the storm shown.
  var HEC = [['hecras', '2-year'], ['hecras10', '10-year'], ['hecras25', '25-year']];
  function surface() { return S.pics[view()] || { homes: 'height', water: 'frequency', ground: 'recharge' }[view()] || 'none'; }
  function picture() { var k = surface(); return k === 'hecras' && D.rasters[S.hec] ? S.hec : k; }
  /* transparency, in percent. Surfaces start at 30 so the ground shows through. */
  function faded(k) { return S.fade[k] === undefined ? D.rasters[k] ? 30 : 0 : S.fade[k]; }
  function fade(k) {
    var o = 1 - faded(k) / 100, set = function (id, prop, v) { if (map.getLayer(id)) map.setPaintProperty(id, prop, v); };
    if (k === 'hecras') return HEC.forEach(function (h) { set('p_' + h[0], 'raster-opacity', o); });
    if (D.rasters[k]) return set('p_' + k, 'raster-opacity', o);
    if (k === 'sky') { if (raining) raining.box.style.opacity = o; return; } if (k === 'water') return set('water', 'raster-opacity', o); if (k === 'flow') { if (flowing) flowing.canvas.style.opacity = o; return; }
    if (k === 'streams') { set('streams', 'line-opacity', o); return set('riverfill', 'fill-opacity', 0.75 * o); }
    if (k === 'areas') { set('areas', 'line-opacity', o); return set('areafill', 'fill-opacity', 0.12 * o); }
    if (k === 'parks') { set('parks', 'line-opacity', o); return set('parkfill', 'fill-opacity', 0.45 * o); }
    if (k === 'buildings') { set('bldflat', 'fill-opacity', 0.45 * o); return set('bld3d', 'fill-extrusion-opacity', 0.96 * o); }
    var l = map.getLayer('t_' + k); if (!l) return;
    if (l.type === 'line') set('t_' + k, 'line-opacity', o); else { set('t_' + k, 'circle-opacity', o); set('t_' + k, 'circle-stroke-opacity', o); }
  }
  function makePins() {
    pins.forEach(function (p) { p.remove(); }); pins = [];
    var tip = $('map').querySelector('.pintip') || el('div.pintip', { 'aria-hidden': 'true' }); $('map').append(tip); tip.classList.remove('on');
    var add = function (f, cls, title, go) {
      var name = function () { var o = $('map').getBoundingClientRect(), r = b.getBoundingClientRect(), half; tip.textContent = title; half = tip.offsetWidth / 2; tip.classList.toggle('low', r.top - o.top < 120); tip.style.left = Math.round(Math.max(inset().l + half + 8, Math.min(r.left - o.left + r.width / 2, o.width - inset().r - half - 8))) + 'px'; tip.style.top = Math.round(r.top - o.top + (r.top - o.top < 120 ? r.height : 0)) + 'px'; tip.classList.add('on'); }, off = function () { tip.classList.remove('on'); };
      var b = el('button.pin' + cls, { 'aria-label': title, onclick: function (e) { e.stopPropagation(); off(); go(); b.classList.add('lit'); popup.on('close', function () { b.classList.remove('lit'); }); }, onfocus: function () { if (b.matches(':focus-visible')) name(); }, onblur: off }); b.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') name(); }); b.addEventListener('pointerleave', off);
      pins.push(new maplibregl.Marker({ element: b }).setLngLat(f).addTo(map));
    };
    if (S.tab === 'water' || S.tab === 'list') D.areas.features.forEach(function (f) { var p = f.properties; if (p.group !== 'built' && !(S.others && p.group !== 'dropped') || S.tab === 'list' && !inList(p.name)) return; add([p.lon, p.lat], (p.events < 6 ? '.e4' : '') + (S.open === f ? '.sel' : ''), p.name, function () { areaCard(f); }); });
    if (S.tab === 'save' && S.part === 'parks' || S.tab === 'list') D.parks.features.forEach(function (f) { var a = f.properties; if (S.tab === 'list' && !inList(a.name)) return; add([a.lon, a.lat], '.park' + (S.open === f ? '.sel' : ''), a.name, function () { parkCard(f); }); });
    if (S.tab === 'homes' || S.tab === 'list') D.homes.features.forEach(function (f) { if (S.tab === 'list' && !inList(f.properties.name) || S.tab === 'homes' && S.src && f.properties.source !== S.src && S.open !== f) return; add(f.geometry.coordinates, '.home' + (S.open === f ? '.sel' : ''), f.properties.name, function () { homeCard(f); }); });
  }
  /* the key sits in the corner of the map: classes of the surface shown, then every overlay that is on */
  function legend() {
    var b = $('legend'), flood = S.tab === 'flood', small = innerWidth < 861, open = S.key === undefined ? !small : S.key, k = picture(), r = !flood && D.rasters[k], had = b.contains(document.activeElement), sim = flood && S.sim;
    var o = Object.keys(THINGS).filter(function (x) { return flood ? S.on[x] && !/areas|parks|buildings/.test(x) && !(x === 'streams' && sim) : S.on[x] && (x !== 'buildings' || map.getZoom() >= 14) || x === 'parks' && S.tab === 'save' && S.part === 'parks'; });
    b.hidden = !r && !sim && !o.length; b.classList.toggle('shut', !open); if (b.hidden) return;
    var name = sim ? 'Water depth' : r ? PICTURES.find(function (p) { return p[0] === surface(); })[1] : 'Map key', tones = sim ? DEPTH.map(function (d) { return 'rgb(' + d[1] + ')'; }) : r ? classes(k).filter(function (c) { return c.c && c.km2 >= 0.1; }).map(function (c) { return c.c; }) : [];
    b.replaceChildren(el('button.keybtn', { 'aria-expanded': String(open), 'aria-label': 'Map key, ' + name, onclick: function () { S.key = !open; legend(); } }, el('span', {}, open || !tones.length ? name : 'Key'), !open && !!tones.length && el('span.ramp', {}, tones.map(function (c) { return el('i', { style: 'background:' + c }); })), icon('chev')));
    if (open) b.append(el('div.keyin', {}, sim ? depthKey() : r && [el('div.unit', {}, el('span', {}, UNIT[k] || r.note), el('span', {}, 'km²')), classKey(k)],
      !!(o.length || sim && S.flow) && el('ul.marks' + (r || sim ? '' : '.only'), {}, sim && S.flow && el('li', {}, el('i.line.onmap', { style: 'color:#fff' }), el('span', {}, 'Flow of water')), o.map(function (x) { return el('li', {}, mark(x), el('span', {}, THINGS[x][0])); }))));
    if (had) b.firstChild.focus({ preventScroll: true });
  }
  function km(ha) { var v = ha / 100; return v.toFixed(v >= 10 ? 1 : v >= 0.1 ? 2 : 3); }      // the files hold hectares; the page shows square kilometres
  /* large figures: the part after the comma or point is dimmed */
  function num(v) { var m = /^(.*\d)([.,]\d+)(\D*)$/.exec(String(v)); return m ? [m[1], el('span.dim', {}, m[2] + m[3])] : [String(v)]; }
  function mark(x) { return el('i.' + (/drains|wards|roads/.test(x) ? 'line' : /streams|areas|parks|buildings/.test(x) ? 'edge' : 'point'), { style: 'color:' + hue(x) }); }
  function depthKey() { return el('ul', {}, DEPTH.map(function (d, i) { return el('li', {}, el('i', { style: 'background:rgb(' + d[1] + ')' }), i === 0 ? '0.15 to 0.5 m' : i === 4 ? 'Over 3.5 m' : d[0] + ' to ' + DEPTH[i + 1][0] + ' m'); }), el('li', {}, el('i', { style: 'background:#ff9d4d' }), 'Building, over 0.3 m')); }
  function classKey(k) { return el('ul', {}, classes(k).filter(function (c) { return c.c && c.km2 >= 0.1; }).map(function (c) { return el('li', {}, el('i', { style: 'background:' + c.c }), el('span', {}, c.label), el('em', {}, c.km2.toFixed(1))); })); }

  /* ------------------------------------------------------------ layer panel, fixed at the left */
  function slider(k, name) {
    var out = el('output', {}, faded(k) + '%');
    return el('label.fade', {}, el('span', {}, 'Transparency'), el('input', { type: 'range', min: 0, max: 100, step: 5, value: faded(k), 'data-k': 'fade-' + k, 'aria-label': 'Transparency of ' + name, oninput: function () { S.fade[k] = +this.value; out.textContent = this.value + '%'; fade(k); } }), out);
  }
  function group(id, name, note, kids) { return el('details.lgroup', { id: 'g-' + id, open: !S.fold[id], ontoggle: function () { S.fold[id] = this.open ? 0 : 1; } }, el('summary', { 'data-k': 'g-' + id }, el('span', {}, name), note && el('small', {}, note)), kids); }
  /* one row for each layer: the switch shows it on the map, its name opens the details; one layer is open at a time */
  function about(k, extra) { return el('div.det', { id: 'det-' + k }, el('p', {}, ABOUT[k][0]), el('p.from', {}, ABOUT[k][1]), extra); }
  function row1(k, name, on, input, sign, extra, pick) {
    var open = S.det === k; if (input) input.setAttribute('aria-label', 'Show ' + name);
    return el('div.layer' + (on ? '.on' : '') + (open ? '.open' : ''), {}, el('div.lrow', {}, sign, el('button.lname', { 'aria-expanded': String(open), 'data-k': 'n-' + k, onclick: function () { S.det = open ? '' : k; if (pick && !on) pick(); else drawer(); var d = $('det-' + k); if (d) d.scrollIntoView({ block: 'nearest' }); } }, el('span', {}, name), icon('chev')), input), open && about(k, extra && extra()));
  }
  function onoff(k, on, go, held) { return el('span.toggle', {}, el('input', { type: 'checkbox', role: 'switch', checked: on, disabled: !!held, 'data-k': 't-' + k, onchange: function (e) { go(e.target.checked); } })); }
  function drawer() {
    var b = $('dockBody'), top = b.scrollTop, had = document.activeElement && b.contains(document.activeElement) && document.activeElement.dataset.k, flood = S.tab === 'flood'; b.replaceChildren();
    b.append(el('div.seg.wide.base', { role: 'group', 'aria-label': 'Base map' }, [['street', 'Street'], ['sat', 'Satellite'], ['relief', 'Terrain']].map(function (x) { return el('button', { 'aria-pressed': String(S.base === x[0]), 'data-k': 'b-' + x[0], onclick: function () { S.base = x[0]; refresh(); } }, x[1]); })));
    if (!flood) b.append(group('surface', 'Surface', '', PICTURES.map(function (p) {
      var k = p[0], on = surface() === k, r = D.rasters[on ? picture() : k], pick = function () { S.pics[view()] = k; refresh(); }, storms = k === 'hecras' && HEC.filter(function (h) { return D.rasters[h[0]]; }), box = el('input', { type: 'radio', name: 'pic', checked: on, 'data-k': 'p-' + k, onchange: pick }); if (k !== 'none' && !r) return null;
      if (k === 'none') return el('div.layer' + (on ? '.on' : ''), {}, el('label.lrow', {}, box, el('span.lname', {}, 'None')));
      return row1(k, p[1], on, null, box, function () {
        return [storms && storms.length > 1 && el('div.seg.wide.sizes', { role: 'group', 'aria-label': 'Storm' }, storms.map(function (h) { return el('button', { 'aria-pressed': String(on && picture() === h[0]), 'data-k': 's-' + h[0], onclick: function () { S.hec = h[0]; S.pics[view()] = k; refresh(); } }, h[1]); })), slider(k, p[1])];
      }, pick);
    })));
    else if (S.sim) b.append(group('surface', 'Simulation', '', [
      row1('water', 'Water depth', true, null, el('i.edge', { style: 'color:rgb(' + DEPTH[1][1] + ')' }), function () { return slider('water', 'Water depth'); }),
      row1('flow', 'Flow lines', S.flow, onoff('flow', S.flow, function (v) { S.flow = v; refresh(); }), el('i.line.onmap', { style: 'color:#fff' }), function () { return slider('flow', 'Flow lines'); }),
      row1('sky', 'Rain and clouds', S.sky, onoff('sky', S.sky, function (v) { S.sky = v; refresh(); }), el('i.rainy', {}, icon('rain')), function () { return slider('sky', 'Rain and clouds'); })]));
    GROUPS.forEach(function (g) {
      var ks = g[2].filter(function (k) { return !flood || !/areas|parks/.test(k) && !(k === 'streams' && S.sim); }); if (!ks.length) return;
      var held = function (k) { return S.tab === 'save' && (k === 'parks' && S.part === 'parks' || k === 'buildings' && S.part === 'roofs'); }, n = ks.filter(function (k) { return S.on[k] || held(k); }).length;
      b.append(group(g[0], g[1], n ? n + ' on' : '', ks.map(function (k) {
        var on = !!S.on[k] || held(k); return row1(k, THINGS[k][0], on, onoff(k, on, function (v) { S.on[k] = v; refresh(); }, held(k)), mark(k), function () { return slider(k, THINGS[k][0]); });
      })));
    });
    b.scrollTop = top; if (had) { var f = b.querySelector('[data-k="' + had + '"]'); if (f) f.focus({ preventScroll: true }); }
  }
  function dock(open) { S.dock = open; if (innerWidth >= 861) store('side', open ? 1 : 0); $('app').classList.toggle('nodock', !open); if ($('layPill')) $('layPill').setAttribute('aria-pressed', open); $('layersBtn').setAttribute('aria-expanded', open); if (S.ready) { legend(); frame(); if (S.full && innerWidth >= 861) home(); } }
  function resetLayers() { S.pics = {}; Object.keys(S.fade).forEach(function (k) { delete S.fade[k]; fade(k); }); S.on = { streams: 1, areas: 1, buildings: 1, roads: 1 }; if (S.sim && S.sim.s.drain) S.on.drains = 1; S.flow = S.sky = true; S.det = ''; S.base = 'relief'; refresh(); }

  /* ------------------------------------------------------------ measure and picture */
  var R0 = 6371008.8, rad = Math.PI / 180;
  function pathLength(p) { return p.slice(1).reduce(function (t, b, i) { var a = p[i], h = Math.pow(Math.sin((b[1] - a[1]) * rad / 2), 2) + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.pow(Math.sin((b[0] - a[0]) * rad / 2), 2); return t + 2 * R0 * Math.asin(Math.sqrt(h)); }, 0); }
  function ringArea(p) { return Math.abs(p.reduce(function (t, a, i) { var b = p[(i + 1) % p.length]; return t + (b[0] - a[0]) * rad * (2 + Math.sin(a[1] * rad) + Math.sin(b[1] * rad)); }, 0) * R0 * R0 / 2); }
  function measure(on) {
    S.rule = on ? { how: 'line', pts: [] } : null; $('ruleBtn').setAttribute('aria-pressed', !!on); $('ruler').hidden = !on; map.getCanvas().style.cursor = on ? 'crosshair' : ''; map.doubleClickZoom[on ? 'disable' : 'enable'](); ruled();
  }
  function ruled() {
    var m = S.rule, p = m ? m.pts : [], F = function (t, c) { return { type: 'Feature', properties: {}, geometry: { type: t, coordinates: c } }; }, f = p.map(function (c) { return F('Point', c); });
    if (p.length > 1) f.push(F('LineString', m.how === 'area' && p.length > 2 ? p.concat([p[0]]) : p)); if (m && m.how === 'area' && p.length > 2) f.push(F('Polygon', [p.concat([p[0]])]));
    if (!map.getSource('rule')) { map.addSource('rule', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }); map.addLayer({ id: 'rulefill', type: 'fill', source: 'rule', filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': '#b3470a', 'fill-opacity': 0.18 } }); map.addLayer({ id: 'ruleline', type: 'line', source: 'rule', filter: ['==', '$type', 'LineString'], paint: { 'line-color': '#b3470a', 'line-width': 3 } }); map.addLayer({ id: 'ruledot', type: 'circle', source: 'rule', filter: ['==', '$type', 'Point'], paint: { 'circle-color': '#fff', 'circle-radius': 5, 'circle-stroke-color': '#b3470a', 'circle-stroke-width': 2.5 } }); }
    map.getSource('rule').setData({ type: 'FeatureCollection', features: f }); if (!m) return;
    var a = m.how === 'area' ? p.length > 2 ? ringArea(p) : 0 : 0, t = m.how === 'area' ? km(a / 1e4) + ' km²' : pathLength(p) >= 1000 ? (pathLength(p) / 1000).toFixed(2) + ' km' : Math.round(pathLength(p)) + ' m';
    $('ruler').replaceChildren(el('div.seg', { role: 'group', 'aria-label': 'Measure' }, [['line', 'Distance'], ['area', 'Area']].map(function (x) { return el('button', { 'aria-pressed': String(m.how === x[0]), onclick: function () { m.how = x[0]; ruled(); } }, x[1]); })), el('b', { id: 'ruleOut', 'aria-live': 'polite' }, p.length ? t : 'Select points'),
      el('button.icb', { title: 'Clear', 'aria-label': 'Clear points', onclick: function () { m.pts = []; ruled(); } }, icon('reset')), el('button.icb', { title: 'Close', 'aria-label': 'Close measure', onclick: function () { measure(false); } }, icon('x')));
  }
  function picturePNG() {          // the map as seen, with its key, scale and credits under it
    map.once('render', function () {
      var FONT = '"Noto Sans", "Noto Sans Devanagari", sans-serif', c = map.getCanvas(), k = c.width / c.clientWidth, W = c.width, x, flood = S.tab === 'flood', r = !flood && D.rasters[picture()], out = document.createElement('canvas');
      var key = flood ? S.sim ? DEPTH.map(function (d, i) { return ['rgb(' + d[1] + ')', i === 0 ? '0.15 to 0.5 m' : i === 4 ? 'Over 3.5 m' : d[0] + ' to ' + DEPTH[i + 1][0] + ' m']; }) : [] : r ? classes(picture()).filter(function (q) { return q.c && q.km2 >= 0.1; }).map(function (q) { return [q.c, q.label]; }) : [];
      Object.keys(THINGS).forEach(function (q) { if (S.on[q] && q !== 'buildings' && !(flood && /areas|parks|streams/.test(q))) key.push([hue(q), THINGS[q][0]]); });
      var css = getComputedStyle(document.body), v = function (n) { return css.getPropertyValue(n).trim(); }; if (S.tab === 'homes') key.push([v('--brand'), 'Slum settlements']); if (S.tab === 'water') key.push([v('--hi'), 'Ranked area, 6 to 8 events'], [v('--mid'), 'Ranked area, 4 to 5 events']); if (view() === 'parks') key.push([v('--green'), 'Parks and grounds']);
      key.forEach(function (q) { q[1] = tr(q[1]); }); x = out.getContext('2d'); x.font = 13 * k + 'px ' + FONT; var px = 16 * k, py = 0, spots = key.map(function (q) { var w = x.measureText(q[1]).width + 44 * k; if (px + w > W) { px = 16 * k; py += 24 * k; } var at = [px, py]; px += w; return at; });
      var H = (key.length ? py + 24 * k : 0) + 74 * k; out.width = W; out.height = c.height + H; x.drawImage(c, 0, 0); if (flood && S.sim && S.flow) { x.globalAlpha = 1 - faded('flow') / 100; x.drawImage(flowing.canvas, 0, 0, W, c.height); x.globalAlpha = 1; }
      var o = c.getBoundingClientRect(); document.querySelectorAll('#map .pin').forEach(function (e) { var b = e.getBoundingClientRect(), n = 9 * k, X = (b.left - o.left + b.width / 2) * k, Y = (b.top - o.top + b.height / 2) * k; x.beginPath(); x.arc(X, Y, n, 0, 7); x.fillStyle = '#fff'; x.fill(); x.beginPath(); x.arc(X, Y, n - 2 * k, 0, 7); x.fillStyle = getComputedStyle(e, '::after').backgroundColor; x.fill(); });
      x.fillStyle = '#fff'; x.fillRect(0, c.height, W, H); x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillStyle = '#12233d'; x.font = '700 ' + 16 * k + 'px ' + FONT; var y0 = c.height + 22 * k;
      x.fillText(tr('Dehradun') + ': ' + tr(flood ? S.sim ? 'simulated water depth' : 'flood simulation' : r ? PICTURES.find(function (q) { return q[0] === surface(); })[1].replace(/^[A-Z](?=[a-z])/, function (m) { return document.documentElement.lang === 'hi' ? m : m.toLowerCase(); }) + (surface() === 'hecras' ? ', ' + r.note : '') : { parks: 'storm storage in parks', roofs: 'rooftop rainwater' }[view()] || 'map'), 16 * k, y0);
      var mpp = 40075016.686 * Math.cos(map.getCenter().lat * rad) / (512 * Math.pow(2, map.getZoom())), nice = [50, 100, 200, 500, 1000, 2000, 5000].filter(function (m) { return m / mpp <= 130; }).pop() || 50, len = nice / mpp * k; if (map.getPitch() < 5) { x.fillRect(W - 16 * k - len, y0 + 6 * k, len, 3 * k); x.font = 12 * k + 'px ' + FONT; x.textAlign = 'right'; x.fillText(tr(dist(nice).replace('.0', '')), W - 16 * k, y0 - 5 * k); x.textAlign = 'left'; }
      x.font = 13 * k + 'px ' + FONT; key.forEach(function (q, i) { var X = spots[i][0], Y = y0 + 28 * k + spots[i][1]; x.fillStyle = q[0]; x.fillRect(X, Y - 6 * k, 16 * k, 12 * k); x.strokeStyle = '#9aa7b8'; x.lineWidth = k * 0.7; x.strokeRect(X, Y - 6 * k, 16 * k, 12 * k); x.fillStyle = '#12233d'; x.fillText(q[1], X + 22 * k, Y); });
      x.fillStyle = '#4a5b73'; x.font = 11 * k + 'px ' + FONT; x.fillText('Base map: ' + (S.base === 'sat' ? 'Imagery © Esri, Maxar, Earthstar Geographics' : S.base === 'street' ? CREDIT : 'SRTM relief' + (KEY ? ', names ' + CREDIT : '')) + '. Layer sources: see Data sources.', 16 * k, out.height - 16 * k);
      out.toBlob(function (b) { var u = URL.createObjectURL(b), a = el('a', { href: u, download: 'dehradun-' + (flood ? 'water-depth' : r ? picture() : view()) + '.png' }); document.body.append(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 5000); }, 'image/png');
    }); map.triggerRepaint();
  }
  function toggle(text, on, go, colour) { return el('label.toggle', {}, colour && el('i.dot', { style: 'background:' + colour }), el('span', {}, text), el('input', { type: 'checkbox', role: 'switch', checked: on, onchange: function (e) { go(e.target.checked); } })); }
  function clicked(e) {
    if (S.rule) { S.rule.pts.push([e.lngLat.lng, e.lngLat.lat]); ruled(); return; }
    var flood = S.tab === 'flood', pts = Object.keys(THINGS).filter(function (k) { return S.on[k] && map.getLayer('t_' + k) && !/drains|wards|roads/.test(k); }).map(function (k) { return 't_' + k; });
    var f = pts.length && map.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: pts })[0];
    if (f) { thingCard(f.layer.id.slice(2), f.properties, f.geometry.coordinates); return; }
    f = S.on.drains && map.getLayer('t_drains') && map.queryRenderedFeatures([[e.point.x - 5, e.point.y - 5], [e.point.x + 5, e.point.y + 5]], { layers: ['t_drains'] })[0]; if (f) { drainCard(f.properties, e.lngLat); return; }
    if (flood && S.sim) { pointInfo(e.lngLat); return; }
    var river = S.on.streams && map.queryRenderedFeatures([[e.point.x - 3, e.point.y - 3], [e.point.x + 3, e.point.y + 3]], { layers: ['riverfill'] })[0]; if (flood) { if (river) riverCard(river.properties, e.lngLat); else wardCard(e.lngLat); return; }
    if (S.tab === 'save' && S.part === 'roofs') { f = map.getZoom() >= 14 && map.queryRenderedFeatures(e.point, { layers: ['bldflat'] })[0]; if (f) { roofInfo(e.lngLat, f.properties.m2); return; } }
    f = map.queryRenderedFeatures(e.point, { layers: ['parkfill'] })[0]; if (f) { parkCard(D.parks.features.find(function (x) { return x.properties.lon === f.properties.lon && x.properties.lat === f.properties.lat; }), e.lngLat); return; }
    f = S.on.areas && map.queryRenderedFeatures(e.point, { layers: ['areafill'] })[0];
    if (f) { areaCard(D.areas.features.find(function (x) { return x.properties.name === f.properties.name; }), e.lngLat); return; }
    if (river) { riverCard(river.properties, e.lngLat); return; } wardCard(e.lngLat);
  }
  /* figures of a place, the same in the map card and in the panel */
  function areaFacts(a) { return [['Ward', a.wards], ['Area', km(a.ha) + ' km²'], ['Buildings', fmt(a.buildings)], ['Height above stream', a.above_stream + ' m'], ['Slope', a.slope + '°'], ['Nearest news report', a.reported + ', ' + dist(a.reported_m)], a.note && ['Signal affected by', a.note.split(':')[0]]]; }
  function homeFacts(f) { var h = f.properties, w = S.sim && S.sim.max ? deepestNear(f.geometry.coordinates) : null; return [['Distance to stream', dist(h.to_stream)], ['Waterlogging signal within 100 m', h.events == null ? 'No data' : h.events + ' of 8 events'], ['Nearest waterlogging area', h.near + ', ' + dist(h.near_m)], h.mp && ['Master Plan 2041 slum list', 'No. ' + h.mp], w != null && ['Simulated depth within 60 m', w < 0.15 ? 'Under 0.15 m' : w.toFixed(1) + ' m']]; }
  function parkFacts(a) { return [a.ward && ['Ward', a.ward], ['Area', km(a.ha) + ' km²'], ['Catchment', km(a.uphill_ha) + ' km²'], ['Inflow, 138 mm storm', vol(a.arrives)], ['Capacity at 30 cm', vol(a.hold)], ['Slope', a.slope + '°'], ['Height above stream', a.above_stream + ' m'], a.by_stream && ['Stream alongside', 'Yes'], a.holder && ['Within', a.holder.replace(/^(a|the) /, '').replace(/^./, function (c) { return c.toUpperCase(); }) + ' land'], ['Nearest waterlogging area', a.near + ', ' + dist(a.near_m)]]; }
  /* pop-ups on the map: name, type, figures, and what can be done next */
  function card(at, kind, name, rows, buttons) {
    rows = rows.filter(Boolean); var go = buttons && buttons.querySelector('.det'), f = rows[0], m = f && /^(~?[\d.,]+)(.*)$/.exec(String(f[1])); if (go) go.remove();
    pop(at, el('div.ch', {}, el('div', {}, el('b', {}, name), el('p.pk', {}, kind)), go), m && el('p.cbig', {}, el('b', {}, num(m[1]), el('small', {}, m[2])), el('span', {}, f[0])), facts(m ? rows.slice(1) : rows), buttons);
  }
  function details(go) { return el('button.go.det', { onclick: go, title: 'Details', 'aria-label': 'Details' }, icon('out')); }
  function saver(name, kind, why, at) { return listBtn(name, kind, why, at, true); }
  function tester(at) { return el('button.btn.sq', { title: 'Simulate flood', 'aria-label': 'Simulate flood here', onclick: function () { testAt(at); } }, icon('wave')); }
  function areaCard(f, at) {
    var a = f.properties, c = [a.lon, a.lat];
    card(at || c, a.group === 'built' ? 'Waterlogging area' + (a.rank ? ', rank ' + a.rank : '') : a.group === 'river' ? 'River bed' : 'Open land', a.name, [['Events with signal', a.events + ' of 8']].concat(areaFacts(a)),
      el('div.acts3', {}, details(function () { if (a.group !== 'built') S.others = true; openArea(f); }), saver(a.name, 'Waterlogging signal', a.events + ' of 8 events, ward ' + a.wards, c), tester(c)));
  }
  function homeCard(f) {
    var h = f.properties, c = f.geometry.coordinates, w = wardAt(c);
    card(c, 'Slum settlement', h.name, [['Height above nearest stream', h.above_stream.toFixed(1) + ' m']].concat(homeFacts(f), [w && ['Ward', w.properties.ward_no + ', ' + w.properties.ward_name], ['Source', h.source === 'cdp' ? 'City plan, 2007' : 'Site visit']]),
      el('div.acts3', {}, details(function () { openHome(f); }), saver(h.name, 'Slum settlement', h.above_stream + ' m above stream', c), tester(c)));
  }
  function parkCard(f, at) {
    var a = f.properties, c = [a.lon, a.lat];
    card(at || c, a.kind === a.name ? 'Park or ground' : a.kind, a.name, [['Storage, 138 mm storm', vol(held(a))]].concat(parkFacts(a)), el('div.acts3', {}, details(function () { openPark(f); }), saver(a.name, 'Park storage', vol(held(a)), c)));
  }
  function thingCard(k, p, at) {
    var w = wardAt(at), one = { tubewells: 'Tube well', tanks: 'Water tank', reported: 'Waterlogging reported in news', sensors: 'Environment sensor', buses: 'Bus stop', bins: 'Waste containers', fire: 'Fire station' }[k];
    card(at, one, p.name || one, [k === 'tubewells' && ['Discharge', +p.lpm ? fmt(p.lpm) + ' litres/min' : 'Not recorded'], k === 'tanks' && ['Type', p.class === 'water_tower' ? 'Overhead' : 'Storage tank'], k === 'tanks' && ['Capacity', 'Not recorded'], k === 'reported' && ['Dated reports', p.reports || 'None'], k === 'reported' && p.dates && ['Dates', p.dates.split('; ').join(', ')], k === 'bins' && ['Containers', p.bins], w && ['Ward', w.properties.ward_no + ', ' + w.properties.ward_name]]);
  }
  function riverCard(p, at) { var w = wardAt(at); card(at, p.kind, p.name === p.kind ? 'Name not recorded' : p.name, [['Mapped area', km(p.ha) + ' km²'], w && ['Ward', w.properties.ward_no + ', ' + w.properties.ward_name]]); }
  function drainCard(p, at) {
    var rows = [['Mapped length', p.m ? dist(p.m) : 'Not recorded'], ['Width and depth', 'Not recorded']], g = cellAt(at), m = S.sim;
    if (S.tab === 'flood' && m && m.max && m.s.drain && g) {
      var best = -1, bd = 1e9, i, L = D.net.links, W = D.sim.cols; for (i = 0; i < L.length; i += 3) { var dd = Math.hypot(L[i] % W - g.c, Math.floor(L[i] / W) - g.r); if (dd < bd) { bd = dd; best = i / 3; } }
      if (bd < 1.6) { var top = 0; m.frames.forEach(function (f) { if (f.drain) top = Math.max(top, f.drain[0][best]); }); rows.push(['Size in simulation', size(m.s.drain) + ' (assumed)'], ['Peak flow', top < 0.01 ? 'Under 0.01 m³/s' : top.toFixed(2) + ' m³/s']); }
    }
    card(at, 'Storm drain', p.stw_name || 'Type not recorded', rows);
  }
  function wardAt(at) {
    var c = at.lng === undefined ? at : [at.lng, at.lat], hit = function (r) { var n = false; for (var i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > c[1] !== r[j][1] > c[1] && c[0] < (r[j][0] - r[i][0]) * (c[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) n = !n; return n; };
    return D.wards.features.find(function (f) { var g = f.geometry; return (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some(function (p) { return hit(p[0]) && !p.slice(1).some(hit); }); });
  }
  function wardCard(at) {
    var f = wardAt(at); if (!f) { if (popup) popup.remove(); return; } var w = f.properties;
    card(at, 'Ward ' + w.ward_no, w.ward_name, [['Area in study boundary', w.km2.toFixed(2) + ' km²'], ['Median elevation', w.elev + ' m'], ['Buildings', fmt(w.buildings)], ['Roof area', km(w.roof_ha) + ' km²'], ['Signal in 4 or more events', w.signal_ha ? km(w.signal_ha) + ' km²' : 'None'], ['Reported in news', w.reports], ['Slum settlements', w.homes], ['Parks and grounds', w.parks], ['Tube wells', w.wells], ['Mapped storm drains', w.drain_km ? w.drain_km + ' km' : 'None']], w.km2 >= 0.01 && el('div.acts3', {}, el('a.btn', { href: 'ward.html#' + w.ward_no }, icon('print'), 'Ward summary')));
    map.getSource('pick').setData(f); popup.on('close', function () { map.getSource('pick').setData(NONE); S.card = null; }); S.card = f; if (S.unhover) S.unhover(true);
  }
  /* with the Wards layer on, the ward under the mouse is highlighted and its figures follow the mouse */
  function wardHover() {
    if (!matchMedia('(hover: hover)').matches) return; var tip = el('div.wardtip', { hidden: true, 'aria-hidden': 'true' }), now = null, want = 0, last;
    map.getContainer().append(tip); map.addSource('hover', { type: 'geojson', data: NONE });
    map.addLayer({ id: 'hoverfill', type: 'fill', source: 'hover', paint: { 'fill-color': '#2f78d0', 'fill-opacity': 0.16 } }, 'bld3d'); map.addLayer({ id: 'hoverline', type: 'line', source: 'hover', layout: { 'line-join': 'round' }, paint: { 'line-color': '#14467c', 'line-width': 3 } }, 'bld3d');
    function off(keep) { tip.hidden = true; if (keep || !now) return; now = null; map.getSource('hover').setData(NONE); }
    function look() {
      want = 0; var f = S.on.wards && !S.rule && wardAt(last.lngLat); if (!f) return off();
      if (f !== now) {
        now = f; var w = f.properties, dark = dim() || S.base === 'sat'; map.getSource('hover').setData(f); map.setPaintProperty('hoverline', 'line-color', dark ? '#9fd0ff' : '#14467c'); map.setPaintProperty('hoverfill', 'fill-color', dark ? '#6fb4ff' : '#2f78d0');
        tip.replaceChildren(el('p.pk', {}, 'Ward ' + w.ward_no), el('b', {}, w.ward_name), facts([['Area in study boundary', w.km2.toFixed(2) + ' km²'], ['Median elevation', w.elev + ' m'], ['Buildings', fmt(w.buildings)], ['Signal in 4 or more events', w.signal_ha ? km(w.signal_ha) + ' km²' : 'None'], ['Reported in news', w.reports], ['Slum settlements', w.homes], ['Mapped storm drains', w.drain_km ? w.drain_km + ' km' : 'None']]));
      }
      tip.hidden = f === S.card; var box = map.getContainer(), x = last.point.x, y = last.point.y, W = tip.offsetWidth, H = tip.offsetHeight;
      tip.style.transform = 'translate(' + Math.round(x + 18 + W > box.clientWidth - inset().r - 8 ? Math.max(8, x - 18 - W) : x + 18) + 'px,' + Math.round(Math.max(8, Math.min(y + 18, box.clientHeight - map.getPadding().bottom - H - 8))) + 'px)';
    }
    map.on('mousemove', function (e) { if (e.originalEvent.buttons) return off(true); if (e.originalEvent.target !== map.getCanvas()) return off(); last = e; if (!want) want = requestAnimationFrame(look); });
    map.on('mouseout', function () { cancelAnimationFrame(want); want = 0; off(); }); S.unhover = off;
  }
  function pop(at) {
    if (popup) popup.remove(); var body = el.apply(null, ['div', {}].concat([].slice.call(arguments, 1))), gone = [];
    if (innerWidth < 861) {          // on a phone the map is too small for a pop-up, so the card sits at the bottom of the screen
      var box = el('div.sheet', { role: 'dialog', 'aria-label': 'Map details' }, body, el('button.icb', { 'aria-label': 'Close', onclick: function () { popup.remove(); } }, icon('x'))); $('app').append(box); map.getSource('spot') || map.addSource('spot', { type: 'geojson', data: NONE }); var c = maplibregl.LngLat.convert(at).toArray();
      if (!map.getLayer('spot')) map.addLayer({ id: 'spot', type: 'circle', source: 'spot', paint: { 'circle-color': '#e08a00', 'circle-radius': 7, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } }); map.getSource('spot').setData({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } });
      popup = { on: function (_, f) { gone.push(f); }, remove: function () { if (!box.isConnected) return; box.remove(); map.getSource('spot').setData(NONE); gone.forEach(function (f) { f(); }); } }; return;
    }
    popup = new maplibregl.Popup({ maxWidth: '360px', className: 'card-pop', anchor: 'left', offset: 20, focusAfterOpen: !!document.querySelector('.pin:focus-visible') }).setLngLat(at).setDOMContent(body).addTo(map);
    var r = popup.getElement().getBoundingClientRect(), m = $('map').getBoundingClientRect(), i = inset(), low = m.bottom - foot() - 12, dx = Math.min(0, r.left - m.left - i.l - 12) || Math.max(0, r.right - m.right + i.r + 16), dy = Math.min(0, r.top - m.top - 130) || Math.max(0, r.bottom - low + 8);
    var o = map.project(map.getCenter()); if (dx || dy) move('easeTo', { center: map.unproject([o.x + dx, o.y + dy]), pitch: map.getPitch(), duration: 350 });      // bring the whole card into view
  }

  /* ------------------------------------------------------------ side panel */
  function setTab(t, quiet) {
    if (popup) popup.remove(); var leave = S.tab !== t && S.open !== null; if (S.tab !== t) { S.open = null; S.all = false; } S.tab = t; history.replaceState(null, '', '#' + t);
    document.querySelectorAll('[role=tab]').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.tab === t); b.tabIndex = b.dataset.tab === t ? 0 : -1; });
    if (!quiet) panel(); refresh(); if (leave && !quiet && !S.goto && S.ready) home();
  }
  function panel() { var p = $('panel'); p.replaceChildren(); p.scrollTop = 0; ({ water: pWater, homes: pHomes, save: pSave, flood: pFlood, list: pList })[S.tab](p); }
  /* pieces every panel is made of */
  function head(p, title, meta, stats) { $('tName').textContent = title; $('tMeta').textContent = meta; p.append(el('header.phead', {}, el('h1', {}, title), el('p.meta', {}, meta), stats && el('dl.kpi', {}, stats.map(function (s) { return el('div', {}, el('dt', {}, s[1]), el('dd', {}, num(s[0]), s[2] && el('small', {}, ' ' + s[2]))); })))); }
  function cols(a, b) { return el('div.cols', { 'aria-hidden': 'true' }, el('span', {}, a), el('span', {}, b)); }
  function row(o) {
    if (o.map) return el('li', {}, el('button.tile', { onclick: o.go }, el('span.th', {}, el('b', {}, o.name), icon('out')), el('span.sub', {}, o.sub), o.map, el('span.tv', {}, el('span.n' + (o.cls || ''), {}, o.n), el('span.v', {}, typeof o.v === 'object' ? o.v : num(o.v), o.u && el('small', {}, ' ' + o.u))), o.bar));
    return el('li', {}, el('button', { onclick: o.go }, el('span.n' + (o.cls || ''), {}, o.n), el('span.t', {}, el('b', {}, o.name), o.sub && el('span.sub', {}, o.sub)), el('span.v', {}, o.v, o.u && el('small', {}, ' ' + o.u)), o.bar));
  }
  /* small map of a place: its outline or point, with the mapped rivers and main roads around it */
  function mini(g, reach, park) {
    var W = 164, H = 74, pts = [], walk = function (c) { if (typeof c[0] === 'number') pts.push(c); else c.forEach(walk); }; walk(g.coordinates); var x = pts.map(function (c) { return c[0]; }), y = pts.map(function (c) { return c[1]; }), a = [Math.min.apply(null, x), Math.min.apply(null, y), Math.max.apply(null, x), Math.max.apply(null, y)];
    var cx = (a[0] + a[2]) / 2, cy = (a[1] + a[3]) / 2, kx = 111320 * Math.cos(cy * Math.PI / 180), ky = 110850, m = Math.max(reach, (a[3] - a[1]) * ky * 0.75, (a[2] - a[0]) * kx * 0.75 * H / W), k = H / 2 / m, X = function (c) { return ((c[0] - cx) * kx * k + W / 2).toFixed(1) + ' ' + (H / 2 - (c[1] - cy) * ky * k).toFixed(1); }, bx = W / 2 / k / kx * 1.05, by = m / ky * 1.05;
    var draw = function (list, poly) { var d = ''; list.forEach(function (f) { if (!f.bb) { var q = [999, 999, -999, -999]; (function go(c) { if (typeof c[0] === 'number') { q = [Math.min(q[0], c[0]), Math.min(q[1], c[1]), Math.max(q[2], c[0]), Math.max(q[3], c[1])]; } else c.forEach(go); })(f.geometry.coordinates); f.bb = q; } if (f.bb[0] > cx + bx || f.bb[2] < cx - bx || f.bb[1] > cy + by || f.bb[3] < cy - by) return; d += path(f.geometry, poly); }); return d; };
    var path = function (q, poly) { var t = q.type, R = t === 'LineString' ? [q.coordinates] : t === 'Polygon' || t === 'MultiLineString' ? q.coordinates : q.coordinates.reduce(function (o, z) { return o.concat(z); }, []); return R.map(function (l) { return 'M' + l.map(X).join('L') + (poly ? 'Z' : ''); }).join(''); };
    var s = el('span.mini' + (park ? '.green' : ''), { 'aria-hidden': 'true' }); s.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '"><path class="mr" d="' + draw(D.rivers.features, true) + '"/><path class="ml" d="' + draw(D.roads.features) + '"/>' + (g.type === 'Point' ? '<circle class="mc" cx="82" cy="37" r="13"/><circle class="mp" cx="82" cy="37" r="4"/>' : '<path class="ma" d="' + path(g, true) + '"/>') + '</svg>'; return s;      // numbers only
  }
  /* figure card with a small chart: bars, or a line with a dashed level */
  function figure(title, v, u, vals, o) {
    var n = vals.length, top = Math.max.apply(null, vals) * 1.05, W = 340, H = 84, Y = function (q) { return (H - 2 - q / top * (H - 8)).toFixed(1); }, s = '', i;
    [0.33, 0.66, 1].forEach(function (f) { s += '<line class="cg" x1="0" x2="' + W + '" y1="' + Y(top * f / 1.05) + '" y2="' + Y(top * f / 1.05) + '"/>'; });
    if (o.level) { var P = vals.map(function (q, j) { return (j / (n - 1) * W).toFixed(1) + ' ' + Y(q); }), cut = vals.filter(function (q) { return q < o.level; }).length; s += '<rect class="cz" x="0" y="0" width="' + (cut / (n - 1) * W).toFixed(1) + '" height="' + H + '"/><polyline class="cl" points="' + P.join(' ') + '"/><polyline class="cl lo" points="' + P.slice(0, cut + 1).join(' ') + '"/><line class="ct" x1="0" x2="' + W + '" y1="' + Y(o.level) + '" y2="' + Y(o.level) + '"/>'; }
    else for (i = 0; i < n; i++) { var w = W / n; s += '<rect class="' + (o.hot && o.hot(i) ? 'ch' : 'cb') + '" x="' + (i * w + w * 0.22).toFixed(1) + '" y="' + Y(vals[i]) + '" width="' + (w * 0.56).toFixed(1) + '" height="' + (H - 2 - Y(vals[i])).toFixed(1) + '" rx="1.5"/>'; }
    var g = el('div.cv', { role: 'img', 'aria-label': o.say }); g.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' + s + '</svg>';      // numbers only
    return el('section.figure', {}, el('p', {}, title), el('b.big', {}, num(v), el('small', {}, ' ' + u)), g, el('p.ends', {}, el('span', {}, o.from), o.mid && el('span.lo', {}, o.mid), el('span', {}, o.to)));
  }
  function pick3(id, label, list, now, go) { return el('div.seg.wide.picks', { id: id, role: 'group', 'aria-label': label }, list.map(function (x) { return el('button', { 'aria-pressed': String(now === x[0]), onclick: function () { go(x[0]); } }, x[2] != null && el('em', {}, x[2]), x[1]); })); }
  function bar(k, c) { return el('span.bar', { 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(1, Math.min(100, k * 100)).toFixed(1) + '%;background:' + c })); }
  function more(n, total) { return !S.all && total > n && el('button.btn.wide.more', { onclick: function () { S.all = true; panel(); } }, 'Show all ' + total); }
  function method() { return el('details.method', {}, el('summary', {}, icon('info'), 'Method and limits'), el('dl', {}, [].slice.call(arguments).map(function (r) { return [el('dt', {}, r[0]), el('dd', {}, r[1])]; }))); }
  function ticks(n) { return el('span.ticks' + (n < 6 ? '.e4' : ''), { 'aria-hidden': 'true' }, [0, 1, 2, 3, 4, 5, 6, 7].map(function (i) { return el('i' + (i < n ? '.on' : '')); })); }
  function sum(a, k) { return a.reduce(function (t, f) { return t + (typeof k === 'function' ? k(f.properties) : f.properties[k]); }, 0); }
  function facts(rows) { return el('dl.facts', {}, rows.filter(Boolean).map(function (r) { return [el('dt', {}, r[0]), el('dd', {}, r[1])]; })); }
  function back(t) { return el('button.back.noprint', { onclick: function () { S.open = null; panel(); refresh(); } }, icon('back'), t); }
  function hero(p, up, title, kind, value, unit, label, gauge) { p.append(back(up), el('header.phead', {}, el('p.meta', {}, kind), el('h1', {}, title)), el('div.headline', {}, el('b', {}, value, unit && el('small', {}, ' ' + unit)), el('span', {}, label), gauge)); }

  function pWater(p) {
    var A = D.areas.features, built = A.filter(function (f) { return f.properties.group === 'built'; });
    var ha = built.map(function (f) { return f.properties.ha; }), often = built.filter(function (f) { return f.properties.events >= 6; }).length;
    head(p, 'Waterlogging signal', 'Sentinel-1 radar, 8 rain events, 2020 to 2025'); p.append(pick3('which', 'Areas listed', [[false, 'Built-up', built.length], [true, 'All areas', A.filter(function (f) { return f.properties.group !== 'dropped'; }).length]], S.others, function (v) { S.others = v; panel(); refresh(); }),
      el('dl.kpi', {}, [[often, '6 to 8 events', 'hi'], [built.length - often, '4 to 5 events', 'mid'], [fmt(sum(built, 'buildings')), 'Buildings', '']].map(function (x) { return el('div', {}, el('dt', {}, x[2] && el('i.st.' + x[2]), x[1]), el('dd', {}, x[0])); })),
      figure('Built-up area with signal', km(sum(built, 'ha')), 'km²', ha, { hot: function (i) { return built[i].properties.events >= 6; }, from: 'Rank 1', to: 'Rank ' + built.length, say: 'Area of each ranked place in square kilometres: ' + ha.map(km).join(', ') }));
    var ul = el('ul.rows.cards', { id: 'places' }); A.forEach(function (f) { var a = f.properties; if (a.group === 'dropped' || a.group !== 'built' && !S.others) return;
      ul.append(row({ n: a.rank || '•', cls: a.rank ? a.events < 6 ? '.e4' : '' : '.plain', name: a.name, sub: a.group === 'built' ? 'Ward ' + a.wards : a.group === 'river' ? 'River bed' : 'Open land', v: a.events, u: '/ 8 events', bar: ticks(a.events), map: mini(f.geometry, 300), go: function () { openArea(f); } })); });
    p.append(ul,
      method(['Data', 'Darker radar return within 100 m after rain, 27 Jul 2020 to 11 Aug 2025'], ['Listed', 'Flagged in 4 or more of 8 events'], ['Accuracy', 'AUC 0.58 against 34 news-reported places (0.5 is chance)'], ['Status', 'Not field verified']));
  }
  function openArea(f) {
    S.open = f; var a = f.properties, p = $('panel'); if (S.tab !== 'water') setTab('water', true); S.open = f; p.replaceChildren(); p.scrollTop = 0;
    hero(p, 'Waterlogging signal', a.name, a.group === 'built' ? 'Built-up area' : a.group === 'river' ? 'River bed' : 'Open land', a.events, '/ 8', 'Rain events with signal', ticks(a.events));
    p.append(facts(areaFacts(a)),
      acts(a.name, 'Waterlogging signal', a.events + ' of 8 events, ward ' + a.wards, [a.lon, a.lat], true));
    fly([a.lon, a.lat], 15.4); makePins(); if (innerWidth < 861) p.focus({ preventScroll: true });
  }
  function acts(name, kind, why, at, test) { return el('div.acts2', {}, listBtn(name, kind, why, at), test && el('button.btn', { onclick: function () { testAt(at); } }, icon('wave'), 'Simulate flood')); }
  function fly(at, z) { S.full = false; if (S.ready) move('flyTo', { center: at, zoom: z, pitch: S.tab === 'flood' ? 60 : 0, duration: 1200 }); }
  // With terrain on, MapLibre 5.24 ends flyTo and easeTo at sea level (transform.elevation stays 0), which puts the camera
  // inside the ground. jumpTo sets the height correctly, so the flight is drawn as a series of jumps.
  var flight = 0;
  function move(how, o) {
    cancelAnimationFrame(flight); S.flying = false;
    if (!map.terrain) return map[how](o);
    map.stop(); var c0 = map.getCenter(), c1 = o.center ? maplibregl.LngLat.convert(o.center) : c0, z0 = map.getZoom(), z1 = o.zoom === undefined ? z0 : o.zoom, p0 = map.getPitch(), b0 = map.getBearing(), b1 = o.bearing === undefined ? b0 : o.bearing;
    var s0 = Math.pow(2, -z0), s1 = Math.pow(2, -z1), begin = performance.now(), still = matchMedia('(prefers-reduced-motion: reduce)').matches; S.flying = true;
    (function step() {
      var k = still ? 1 : Math.min(1, (performance.now() - begin) / o.duration), e = k * k * (3 - 2 * k), z = z0 + (z1 - z0) * e, f = Math.abs(z1 - z0) < 0.3 ? e : (s0 - Math.pow(2, -z)) / (s0 - s1);
      if (k === 1) S.flying = false; else flight = requestAnimationFrame(step);
      map.jumpTo({ center: [c0.lng + (c1.lng - c0.lng) * f, c0.lat + (c1.lat - c0.lat) * f], zoom: z, pitch: p0 + (o.pitch - p0) * e, bearing: b0 + (b1 - b0) * e });
    })();
  }
  function pHomes(p) {
    var h = homesSorted(), hs = h.map(function (f) { return f.properties.above_stream; }), L2 = h.filter(function (f) { return !S.src || f.properties.source === S.src; }), site = h.filter(function (f) { return f.properties.source === 'site'; }).length, n = S.all ? L2.length : 12, c = function (t) { return h.filter(function (f) { return t(f.properties); }).length; };
    head(p, 'Slum settlements', 'Elevation and distance relative to streams');
    var kp = [[c(function (a) { return a.above_stream < 2; }), 'Under 2 m above stream'], [c(function (a) { return a.to_stream <= 50; }), 'Within 50 m of stream']];
    p.append(pick3('from', 'Source of position', [['', 'All', h.length], ['site', 'Site visit', site], ['cdp', 'City plan', h.length - site]], S.src, function (v) { S.src = v; S.all = false; panel(); refresh(); }), el('dl.kpi', {}, kp.map(function (x) { return el('div', {}, el('dt', {}, x[1]), el('dd', {}, x[0])); })), figure('Median height above stream', ((hs[53] + hs[54]) / 2).toFixed(1), 'm', hs, { level: 2, from: 'Lowest', mid: '2 m', to: 'Highest', say: 'Height above stream of the ' + h.length + ' settlements, lowest to highest' }));
    var ul = el('ul.rows.cards', {}); L2.slice(0, n).forEach(function (f, i) { var a = f.properties; ul.append(row({ n: i + 1, cls: '.blue', name: a.name, sub: dist(a.to_stream) + ' from stream', v: a.above_stream.toFixed(1), u: 'm above stream', map: mini(f.geometry, 350), go: function () { openHome(f); } })); });
    p.append(ul, more(n, L2.length), method(['Positions', '15 from site visits, 93 from the City Development Plan map, 2007'], ['Accuracy', 'Map positions 20 to 100 m'], ['Height and distance', 'SRTM, 30 m grid, to stream lines drawn from it. The rivers on the map are Smart City outlines']));
  }
  /* ------------------------------------------------------------ save water */
  var vol = function (m3) { return m3 >= 1e7 ? (m3 / 1e7).toFixed(1) + ' crore m³' : m3 >= 1e5 ? (m3 / 1e5).toFixed(1) + ' lakh m³' : fmt(Math.round(m3)) + ' m³'; };
  function pSave(p) {
    var P = [['parks', 'Parks'], ['ground', 'Recharge'], ['roofs', 'Roofs']], R = D.roofs, K = D.parks.features;
    var T = { parks: ['Storm storage in parks', 'Storage at 30 cm depth, 2-year storm (138 mm)', [[K.length, 'Parks and grounds'], [km(sum(K, 'ha')), 'Total area', 'km²']]], ground: ['Recharge screening', 'Slope, building cover, land cover, distance to stream', null], roofs: ['Rooftop rainwater', 'June to September, mean of 1998 to 2025', [[km(R.roof_ha), 'Roof area', 'km²'], [fmt(R.monsoon_mm), 'Rainfall', 'mm'], [fmt(R.buildings), 'Buildings']]] }[S.part];
    head(p, T[0], T[1]); p.append(el('div.seg.wide.picks', { role: 'group', 'aria-label': 'Rainwater layer', id: 'parts' }, P.map(function (x) { return el('button', { 'aria-pressed': String(S.part === x[0]), onclick: function () { S.part = x[0]; S.open = null; S.all = false; if (popup) popup.remove(); panel(); refresh(); } }, x[1]); })));
    if (T[2]) p.append(el('dl.kpi', {}, T[2].map(function (s) { return el('div', {}, el('dt', {}, s[1]), el('dd', {}, num(s[0]), s[2] && el('small', {}, ' ' + s[2]))); })));
    ({ parks: pParks, ground: pGround, roofs: pRoofs })[S.part](p);
  }
  function held(a) { return Math.min(a.hold, a.arrives); }
  function pParks(p) {
    var K = D.parks.features, hv = K.map(function (f) { return held(f.properties); }), ul = el('ul.rows.cards', { id: 'parks' }), top = held(K[0].properties);
    K.slice(0, S.all ? 99 : 12).forEach(function (f, i) { var a = f.properties; ul.append(row({ n: i + 1, cls: '.green', name: a.name, sub: a.kind === a.name ? km(a.ha) + ' km²' : a.kind + ', ' + km(a.ha) + ' km²', map: mini(f.geometry, 200, 1), v: fmt(held(a)), u: 'm³', bar: bar(held(a) / top, 'var(--green)'), go: function () { openPark(f); } })); });
    p.append(figure('Storage of each park', (sum(K, held) / 1e5).toFixed(1), 'lakh m³', hv, { from: 'Rank 1', to: 'Rank ' + K.length, say: 'Storage of the ' + K.length + ' parks, largest first' }), ul, more(12, K.length), method(['Storage', 'Area × 30 cm, limited to the runoff that reaches the park'], ['Runoff', '70% of 138 mm on the land draining to it. Stream flow not counted'], ['Outlines', 'OpenStreetMap, December 2026. Not all parks are mapped']));
  }
  function openPark(f) {
    if (S.tab !== 'save' || S.part !== 'parks') { S.part = 'parks'; setTab('save', true); } S.open = f; var a = f.properties, p = $('panel'), full = Math.min(1, a.hold / a.arrives); p.replaceChildren(); p.scrollTop = 0;
    hero(p, 'Parks', a.name, a.kind, fmt(held(a)), 'm³', 'Storage in a 2-year storm, ' + Math.round(full * 100) + '% of inflow', bar(full, 'var(--green)'));
    p.append(facts(parkFacts(a)),
      acts(a.name, 'Park storage', vol(held(a)), [a.lon, a.lat]));
    fly([a.lon, a.lat], 15.6); makePins();
  }
  function pGround(p) {
    var c = classes('recharge'), all = c.reduce(function (t, x) { return t + x.km2; }, 0);
    p.append(el('div.stackbar', { role: 'img', 'aria-label': c.map(function (x) { return x.label + ' ' + x.km2.toFixed(1) + ' km²'; }).join(', ') }, c.map(function (x) { return el('i', { style: 'flex:' + x.km2 + ';background:' + x.c }); })), cols('Class', 'Area'),
      el('ul.rows.still', { id: 'ground' }, c.map(function (x) { return el('li', {}, el('i.sw', { style: 'background:' + x.c }), el('b', {}, x.label), el('span.v', {}, x.km2.toFixed(1), el('small', {}, ' km²')), el('span.pc', {}, Math.round(x.km2 / all * 100) + '%')); })),
      toggle('Tube wells (182)', !!S.on.tubewells, function (v) { S.on.tubewells = v; refresh(); }, hue('tubewells')),
      el('h2', {}, 'Depth to groundwater, 2006'), facts([['Southern edge', '5 to 10 m'], ['Central valley', '10 to 15 m'], ['Near the hills', 'Over 15 m'], ['Aquifer', 'Doon Gravels']]), el('p.src', {}, 'Central Ground Water Board, 2011'),
      method(['Open', 'Building cover under 10%, slope up to 3°'], ['Partly built', 'Building cover under 30%, slope up to 6°'], ['River strip', 'Within 30 m of a stream and under 1 m above it'], ['Not included', 'Soil and present groundwater depth']));
  }
  function pRoofs(p) {
    var R = D.roofs, out = el('output'), big = el('b'), ul = el('ul.rows.cards', { id: 'roofs' }), top = R.wards[0].roof_ha;
    var get = function (ha) { return ha * 1e4 * R.monsoon_mm / 1000 * R.coefficient * S.harvest / 100; };
    p.append(el('div.headline.box', {}, big, el('span', {}, 'Rainwater collected per monsoon'), el('label.field', {}, el('span', {}, 'Share of roofs'), out, el('input', { type: 'range', min: 5, max: 100, step: 5, value: S.harvest, oninput: function (e) { S.harvest = +e.target.value; sync(); } }))));
    var subs = R.wards.slice(0, S.all ? 99 : 12).map(function (w, i) { var t = el('span'), wf = D.wards.features.find(function (q) { return q.properties.ward_no === String(w.ward); }); ul.append(row({ n: i + 1, cls: '.blue', name: w.name, sub: 'Ward ' + w.ward + ', ' + fmt(w.buildings) + ' buildings', map: wf && mini(wf.geometry, 300), v: t, bar: bar(w.roof_ha / top, 'var(--brand)'), go: function () { fly([w.lon, w.lat], 14.6); } })); return [t, w]; });
    function sync() { out.textContent = S.harvest + '%'; big.textContent = vol(get(R.roof_ha)); subs.forEach(function (x) { x[0].textContent = vol(get(x[1].roof_ha)); }); } sync();
    p.append(ul, more(12, R.wards.length), method(['Volume', 'Roof area × rainfall × 0.8'], ['Rainfall', 'CHIRPS v3.0'], ['Roof area', 'Google Open Buildings V3, inside the city outline'], ['Single roof', 'Select a building on the map']));
  }
  function roofInfo(at, m2) { var R = D.roofs, m3 = m2 * R.monsoon_mm / 1000 * R.coefficient; pop(at, el('b', {}, fmt(Math.round(m3 / 5) * 5) + ' m³ per monsoon'), el('div', {}, 'Roof area ' + fmt(m2) + ' m²')); }
  function homesSorted() { return D.homes.features.slice().sort(function (a, b) { return a.properties.above_stream - b.properties.above_stream || a.properties.to_stream - b.properties.to_stream; }); }
  function openHome(f) {
    var h = f.properties, p = $('panel'); if (S.tab !== 'homes') setTab('homes', true); S.open = f; p.replaceChildren(); p.scrollTop = 0;
    hero(p, 'Slum settlements', h.name, h.source === 'cdp' ? 'City Development Plan map, 2007' : 'Site visit', h.above_stream.toFixed(1), 'm', 'Height above nearest stream');
    p.append(facts(homeFacts(f)),
      acts(h.name, 'Slum settlement', h.above_stream + ' m above stream', f.geometry.coordinates, true));
    fly(f.geometry.coordinates, 15.6); makePins();
  }
  function testAt(c) { S.goto = c; setTab('flood'); if (S.sim) fly(c, 16); }
  function inList(n) { return S.list.some(function (x) { return x.name === n; }); }
  function listBtn(name, kind, why, at, small) {
    var b = el(small ? 'button.btn' : 'button.btn.main', { onclick: function () { if (inList(name)) S.list = S.list.filter(function (x) { return x.name !== name; }); else S.list.push({ name: name, kind: kind, why: why, at: at, note: '' }); store('list', S.list); say(); count(); } });
    function say() { var on = inList(name); b.replaceChildren(icon(on ? 'check' : 'plus'), on ? 'Saved' : small ? 'Save' : 'Save place'); b.setAttribute('aria-pressed', on); } say(); return b;
  }
  function pList(p) {
    head(p, 'Saved places', S.list.length ? S.list.length + (S.list.length === 1 ? ' place' : ' places') + ', stored in this browser' : 'No places saved');
    if (!S.list.length) { p.append(el('div.empty', {}, icon('save'), el('p', {}, 'Use Save place on any area, settlement or park.'))); return; }
    S.list.forEach(function (x, i) { p.append(el('section.saved', {}, el('div', {}, el('b', {}, x.name), el('span.sub', {}, x.kind + ', ' + x.why)), el('div.noprint.tools', {}, el('button.icb', { title: 'Show on map', 'aria-label': 'Show ' + x.name + ' on map', onclick: function () { fly(x.at, 15.5); } }, icon('pin')), el('button.icb', { title: 'Remove', 'aria-label': 'Remove ' + x.name, onclick: function () { S.list.splice(i, 1); store('list', S.list); panel(); refresh(); } }, icon('bin'))), el('textarea', { rows: 2, value: x.note, placeholder: 'Note', 'aria-label': 'Note for ' + x.name, oninput: function (e) { x.note = e.target.value; store('list', S.list); } }))); });
    p.append(el('div.acts2.noprint', {}, el('button.btn.main', { onclick: function () { print(); } }, icon('print'), 'Print'), el('button.btn', { onclick: function () { save('dehradun-places.csv', [['Place', 'Type', 'Value', 'Longitude', 'Latitude', 'Note']].concat(S.list.map(function (x) { return [x.name, x.kind, x.why, x.at[0], x.at[1], x.note]; }))); } }, icon('down'), 'CSV')));
  }
  function save(name, rows) { var a = el('a', { href: URL.createObjectURL(new Blob(['\ufeff' + rows.map(function (r) { return r.map(function (v) { v = String(v == null ? '' : v); if (/^[=+@]|^-\D/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n')], { type: 'text/csv' })), download: name }); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000); }

  /* ------------------------------------------------------------ flood test */
  // Totals come from layers/storms.json (tools/chirps_storms.py): largest one-day rain of each year, CHIRPS v3.0, 1998 to 2025.
  var STORMS = { two: ['2-year', 138, 12], ten: ['10-year', 191, 12], twentyfive: ['25-year', 218, 12], aug: ['11 Aug 2025', 121, 12], own: ['Custom', null, null] };
  function pFlood(p) {
    head(p, 'Flood simulation', '2D surface flow, 30 m grid, uncalibrated');
    var out = {}, box = el('div.storms', { role: 'radiogroup', 'aria-label': 'Storm', id: 'storms' }), own = el('div.box', { hidden: S.storm !== 'own' });
    Object.keys(STORMS).forEach(function (k) { var s = STORMS[k]; box.append(el('label', {}, el('input.sr', { type: 'radio', name: 'storm', checked: S.storm === k, onchange: function () { S.storm = k; if (s[1]) { S.rain = s[1]; S.hours = s[2]; } own.hidden = k !== 'own'; sync(); } }), el('span', {}, s[0]), el('b', {}, s[1] || '–', el('small', {}, ' mm')))); });
    function field(k, text, min, max, step, unit) { var o = out[k] = [el('output'), el('input', { type: 'range', min: min, max: max, step: step, value: S[k], oninput: function (e) { S[k] = +e.target.value; sync(); } }), unit]; return el('label.field', {}, el('span', {}, text), o[0], o[1]); }
    function sync() { Object.keys(out).forEach(function (k) { out[k][0].textContent = S[k] + out[k][2]; out[k][1].value = S[k]; }); }
    own.append(field('rain', 'Rainfall', 20, 300, 5, ' mm'), field('hours', 'Duration', 1, 24, 1, ' h'));
    p.append(el('h2', {}, 'Rainfall in 12 hours'), box, own, field('runoff', 'Runoff share', 30, 100, 5, '%'), el('h2', { id: 'dsT' }, 'Storm drain size ', el('small', {}, '(assumed)')), el('div.seg.wide.sizes', { id: 'dsize', role: 'group', 'aria-labelledby': 'dsT' }, [[0, 'None'], [0.6, '0.6 m'], [1, '1 m'], [1.5, '1.5 m']].map(function (x) { return el('button', { 'aria-pressed': String(S.drain === x[0]), 'aria-label': x[0] ? x[1] + ' wide and deep' : 'No drains', onclick: function () { S.drain = x[0]; [].forEach.call(this.parentNode.children, function (b) { b.setAttribute('aria-pressed', b === this); }, this); } }, x[1]); })),
      el('button.btn.main.wide', { id: 'run', onclick: run, disabled: S.busy }, icon('wave'), S.sim ? 'Run again' : 'Run simulation'));
    if (S.sim && S.sim.max) result(p);
    p.append(method(['Model', 'Simplified shallow-water equations, solved in the browser'], ['Drawing', 'Water edges smoothed from 30 m cells. Figures use the cells'], ['Rainfall', 'CHIRPS v3.0 return periods. 11 Aug 2025: Dehradun station'], ['Terrain', 'SRTM, 30 m'], ['Storm drains', '51 km mapped by Smart City. Width equals depth, one size for all, as the source gives none. Flow direction follows the ground'], ['Flow lines', 'Simulated direction. Faster lines are faster water, not to scale'], ['Not included', 'Unmapped drains, bridges, walls and flood banks'], ['Use', 'Screening only, not design']),
      el('h2', {}, 'HEC-RAS 2D'), el('div.acts2', {}, el('a.btn', { href: 'hecras.html' }, 'Guide'), el('a.btn', { href: L + 'dehradun_hecras_inputs.zip', download: true }, icon('down'), 'Input files')));
    sync();
  }
  function size(d) { return d + ' × ' + d + ' m'; }
  function result(p) {
    var m = S.sim, s = m.s, near = homesSorted().map(function (f) { return [f, deepestNear(f.geometry.coordinates)]; }).filter(function (x) { return x[1] >= 0.3; }).sort(function (a, b) { return b[1] - a[1]; });
    p.append(el('h2', {}, 'Result, ' + s.rain + ' mm in ' + s.hours + ' h'), el('dl.kpi', {}, [[Math.max.apply(null, m.frames.map(function (f) { return f.area; })).toFixed(1), 'Peak flooded area', 'km²'], [fmt(Math.round(m.buildings / 100) * 100), 'Buildings over 0.3 m'], [near.length, 'Settlements over 0.3 m']].map(function (x) { return el('div', {}, el('dt', {}, x[1]), el('dd', {}, x[0], x[2] && el('small', {}, ' ' + x[2]))); })));
    p.append(facts([['Storm drains', s.drain ? size(s.drain) + ' (assumed)' : 'Not used']]));
    if (near.length) p.append(cols('Settlement', 'Depth within 60 m'), el('ul.rows', {}, near.slice(0, 8).map(function (x, i) { return row({ n: i + 1, cls: '.blue', name: x[0].properties.name, v: x[1].toFixed(1), u: 'm', bar: bar(x[1] / near[0][1], '#4096ff'), go: function () { fly(x[0].geometry.coordinates, 16); } }); })));
    p.append(el('div.chips', {}, [['Rispana Bridge', [78.057023, 30.295023]], ['GMS Road', [78.0165, 30.2999]], ['Doon University', [78.0465, 30.2665]]].map(function (x) { return el('button.chip', { onclick: function () { fly(x[1], 16); } }, icon('pin'), x[0]); }), el('button.chip', { onclick: saveRun }, icon('down'), 'Flow data (CSV)')));
  }
  var worker, SC = 2, cv, cx, img, px, lut, grid, damp, kern;
  function paint() {
    hues(); lut = new Uint32Array(500);      // colour of each class at its middle depth, blended in between
    var at = [0.325, 0.75, 1.5, 2.75, 4.25]; for (var i = 0; i < 500; i++) { var h = i / 100, k = 0; while (k < 3 && h >= at[k + 1]) k++; var f = Math.max(0, Math.min(1, (h - at[k]) / (at[k + 1] - at[k]))), c = [0, 1, 2].map(function (j) { return Math.round(DEPTH[k][1][j] + (DEPTH[k + 1][1][j] - DEPTH[k][1][j]) * f); }); lut[i] = (c[2] << 16 | c[1] << 8 | c[0]) >>> 0; }
  }
  function canvasLayer() {
    var m = D.sim; cv = el('canvas', { width: m.cols * SC, height: m.rows * SC }); cx = cv.getContext('2d'); img = cx.createImageData(cv.width, cv.height); px = new Uint32Array(img.data.buffer); grid = new Float32Array(m.rows * m.cols); damp = new Float32Array(m.rows * m.cols);
    paint();
    kern = []; for (var i = 0; i < SC; i++) { var t = (i + 0.5) / SC - 0.5; kern.push([0.5 * (0.5 - t) * (0.5 - t), 0.75 - t * t, 0.5 * (0.5 + t) * (0.5 + t)]); }
    map.addSource('water', { type: 'canvas', canvas: cv, coordinates: m.corners, animate: false }); map.addSource('split', { type: 'geojson', data: NONE }); map.addLayer({ id: 'split', type: 'circle', source: 'split' }, 'riverfill');      // an empty layer: it lets the 3D map keep the ground below the water
    map.addLayer({ id: 'water', type: 'raster', source: 'water', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0 } }, 'riverfill');
    flowing = FlowLines(map, D.sim, D.net); raining = Rain(map);
  }
  function draw() {
    var m = S.sim; if (!m || !m.frames.length) return; var W = D.sim.cols, n = m.cells.length, k, a, b, f, w2 = W * SC;
    if (S.view === 'max' && m.max) for (k = 0; k < n; k++) grid[m.cells[k]] = m.max[k] / 1000;
    else { var i = Math.min(Math.floor(S.t), m.frames.length - 1); a = m.frames[i].d; b = m.frames[Math.min(i + 1, m.frames.length - 1)].d; f = S.t - i; for (k = 0; k < n; k++) grid[m.cells[k]] = (a[k] + (b[k] - a[k]) * f) / 1000; }
    px.fill(0); damp.fill(0); var near = draw.near || (draw.near = new Uint8Array(grid.length)), x, y, p, q; near.fill(0);
    for (k = 0; k < n; k++) { var c = m.cells[k], w = Math.max(0, Math.min(1, (grid[c] - 0.1) / 0.1)); if (!w) continue; damp[c] = w; for (y = -W; y <= W; y += W) for (x = -1; x < 2; x++) near[c + y + x] = 1; }
    for (k = 0; k < n; k++) {                       // rounded edges and blended depths, from each cell and its 8 neighbours; for the picture only
      c = m.cells[k]; if (!near[c]) continue; var o = Math.floor(c / W) * SC * w2 + (c % W) * SC;
      for (y = 0; y < SC; y++) for (x = 0; x < SC; x++) {
        var ws = 0, hs = 0; for (q = 0; q < 3; q++) for (p = 0; p < 3; p++) { var j = c + (q - 1) * W + p - 1, g = damp[j]; if (g) { g *= kern[y][q] * kern[x][p]; ws += g; hs += g * grid[j]; } }
        if (ws <= 0.24) continue; var h = hs / ws; px[o + y * w2 + x] = (Math.min(1, (ws - 0.24) / 0.2) * 235 << 24 | lut[h > 4.99 ? 499 : h * 100 | 0]) >>> 0;
      }
    }
    // the 3D ground keeps old pictures unless told to drop them
    cx.putImageData(img, 0, 0); upload(); var fr = m.frames[moment()]; if (fr !== draw.f) { draw.f = fr; flowing.set(m.cells, fr.d, fr.uv, fr.drain); } stats(); wet();
  }
  /* sends the picture to the graphics card once; on the 3D ground only the water and what lies on it is drawn again, the ground below is kept */
  function upload() {
    var s = map.getSource('water'), tm = map.terrain && (map.terrain.tileManager || map.terrain.sourceCache), q = map.painter && map.painter.renderToTexture, at = q && q._stacks ? q._stacks.findIndex(function (l) { return l.indexOf('water') >= 0; }) : -1; s.play();
    if (tm && at > 0 && tm._tiles) Object.keys(tm._tiles).forEach(function (k) { var t = tm._tiles[k]; if (t.rtt && t.rtt.length > at) t.rtt.length = at; }); else if (tm && tm.freeRtt) tm.freeRtt();
    if (!upload.on) { upload.on = true; map.once('render', function () { upload.on = false; s.pause(); }); } map.triggerRepaint();
  }
  /* MapLibre draws the 3D ground at twice the screen's sharpness; on ordinary screens once is enough */
  function lighten() { if ((devicePixelRatio || 1) >= 1.5) return; var t = map.terrain, q = map.painter && map.painter.renderToTexture; if (t && q && q.pool && q.pool._objects && !q.pool._objects.length && q.pool._tileSize === t.tileManager.tileSize * t.qualityFactor) { t.qualityFactor = 1; q.pool._tileSize = t.tileManager.tileSize; q.pool._size = 60; } }
  function moment() {              // the frame with speeds nearest to the time shown; in Maximum view, the time of most flooding
    var m = S.sim, i = Math.min(Math.floor(S.t), m.frames.length - 1); if (S.view === 'max') i = m.frames.reduce(function (b, f, j) { return f.uv && f.area > m.frames[b].area ? j : b; }, 0); while (i > 0 && !m.frames[i].uv) i--; return i;
  }
  function stats() {
    var m = S.sim, i = Math.min(Math.round(S.t), m.frames.length - 1), f = m.frames[i], pk = S.view === 'max' && m.max;
    $('sT').textContent = pk ? 'All' : hm(S.t * m.every); $('sR').textContent = (pk ? Math.max.apply(null, m.frames.map(function (x) { return x.rain; })) : rainNow()).toFixed(0) + ' mm/h'; $('sA').textContent = (pk ? wetMax() : f.area).toFixed(1) + ' km²'; $('sD').textContent = (pk ? Math.max.apply(null, m.frames.map(function (x) { return x.deep; })) : f.deep).toFixed(1) + ' m'; $('sB').textContent = '~' + fmt(Math.round((pk ? m.buildings : f.buildings) / 100) * 100);
    $('scrub').value = S.t; var pc = Math.min(100, S.t / (m.total - 1) * 100), full = $('fill').parentNode; full.style.setProperty('--at', pc.toFixed(2) + '%'); full.classList.toggle('low', pc < 14); $('pc').textContent = Math.round(pc) + '%'; $('scrub').setAttribute('aria-valuetext', hm(S.t * m.every) + ', ' + Math.round(pc) + '% of the storm time');
  }
  function wetMax() { var m = S.sim; if (!m.wet) { m.wet = 0; for (var k = 0; k < m.max.length; k++) if (m.max[k] > 150) m.wet++; m.wet *= D.sim.cell * D.sim.cell / 1e6; } return m.wet; }
  function chart() {
    var m = S.sim, s = '', n = m.total - 1, w = 1000 / n, top = 2 * m.s.rain / m.s.hours, am = Math.max(0.5, Math.max.apply(null, m.frames.map(function (f) { return f.area; }))) * 1.1;
    m.frames.forEach(function (f, i) { var h = f.rain / top * 26; if (h > 0) s += '<rect x="' + (i * w - w / 2).toFixed(1) + '" y="0" width="' + Math.max(1, w - 1).toFixed(1) + '" height="' + h.toFixed(1) + '" fill="#6fb3ff" opacity=".7"/>'; });
    s += '<polyline fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" points="' + m.frames.map(function (f, i) { return (i * w).toFixed(1) + ',' + (53 - f.area / am * 44).toFixed(1); }).join(' ') + '"/>';
    $('chart').innerHTML = s;                        // numbers only
  }
  function run() {
    if (S.busy) return; stop(); if (worker) worker.terminate(); worker = new Worker('js/flood-worker.js' + V); S.busy = true; clearWet(); if (innerWidth < 861) $('panel').scrollTop = 0;
    var s = { rain: S.rain, hours: S.hours, runoff: S.runoff, drain: S.drain }; if (s.drain) S.on.drains = 1; else delete S.on.drains; bars(s); $('run').disabled = true;
    worker.onmessage = function (e) {
      var d = e.data;
      if (d.type === 'start') { S.sim = { s: s, cells: d.cells, total: d.frames, every: d.every, frames: [] }; S.view = 'now'; press(); $('scrub').max = d.frames - 1; $('tEnd').textContent = hm((d.frames - 1) * d.every); grid.fill(0); refresh(); if (S.goto) { fly(S.goto, 16); S.goto = null; } else home(); }
      else if (d.type === 'frame') { S.sim.frames.push(d); S.t = S.sim.frames.length - 1; step(d); if (performance.now() - (draw.last || 0) > 300) { draw(); chart(); draw.last = performance.now(); } }
      else if (d.type === 'done') { S.sim.max = d.max; S.sim.buildings = d.buildings; S.sim.error = d.error; end(); refresh(); chart(); S.t = 0; if (S.tab === 'flood') { panel(); play(); if (innerWidth < 861) requestAnimationFrame(home); } markWet(); }
      else { end(); pop(map.getCenter(), el('b', {}, 'The simulation could not start.'), el('div', {}, 'Reload the page and try again. If it still fails, use a recent version of Chrome, Edge or Firefox.')); }
    };
    worker.onerror = function () { worker.onmessage({ data: { type: 'fail' } }); };
    worker.postMessage({ rainMm: s.rain, hours: s.hours, runoff: s.runoff / 100, lagH: 1, after: 3, drain: s.drain });
  }
  /* the percentage is the share of the storm already computed: 181 time steps of 5 minutes for a 12-hour storm */
  function meter(text, k) { $('progress').hidden = false; $('pText').textContent = text; $('pNum').textContent = Math.floor(k * 100 + 1e-6); $('pPct').setAttribute('aria-valuenow', Math.floor(k * 100 + 1e-6)); }
  function bars(s) {
    meter('Computing water depth, ' + s.rain + ' mm in ' + s.hours + ' h', 0); $('progress').classList.add('sim'); $('pBars').replaceChildren.apply($('pBars'), Array.from({ length: 61 }, function () { return el('i'); })); $('pTime').textContent = '0 h 00 min'; $('pAll').textContent = ' of ' + (s.hours + 3) + ' h'; $('pWet').textContent = '0.0 km²';
  }
  function step(d) {
    var n = S.sim.frames.length, k = n / S.sim.total, b = $('pBars').children, j = Math.min(60, Math.floor(k * 61)), top = 2 * S.sim.s.rain / S.sim.s.hours; meter($('pText').textContent, k); $('pTime').textContent = hm(d.t); $('pWet').textContent = d.area.toFixed(1) + ' km²';
    for (var i = 0; i <= j; i++) if (!b[i].className) { b[i].className = 'on'; b[i].style.height = Math.max(3, d.rain / top * 40) + 'px'; }
  }
  function end() { S.busy = false; $('progress').hidden = true; if (worker) worker.terminate(); worker = null; if ($('run')) $('run').disabled = false; }
  var ICON = { play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3l15 9-15 9z"/></svg>', pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h5v18H5zM14 3h5v18h-5z"/></svg>' };
  function button() { $('play').innerHTML = S.playing ? ICON.pause : ICON.play; $('play').setAttribute('aria-label', S.playing ? 'Pause' : 'Play'); }
  function stop() { S.playing = false; button(); }
  function play() {
    if (!S.sim || !S.sim.max) return; if (S.t >= S.sim.total - 1.01) S.t = 0; S.view = 'now'; press(); S.playing = true; button(); var last = performance.now(), per = Math.max(110, 14000 / S.sim.total);
    (function tick(now) { if (!S.playing || S.tab !== 'flood') { stop(); return; } var dt = (now || last) - last; if (dt > 80) { S.t = Math.min(S.sim.total - 1, S.t + dt / per); last = now; draw(); if (S.t >= S.sim.total - 1) { stop(); return; } } requestAnimationFrame(tick); })();
  }
  function press() { $('vNow').setAttribute('aria-pressed', S.view === 'now'); $('vMax').setAttribute('aria-pressed', S.view === 'max'); }
  function cellAt(lngLat) {                          // map position to grid cell, by the same corner stretch the picture uses
    var q = D.sim.corners.map(function (c) { var m = maplibregl.MercatorCoordinate.fromLngLat(c); return [m.x, m.y]; }), p = maplibregl.MercatorCoordinate.fromLngLat(lngLat), u = 0.5, v = 0.5;
    for (var i = 0; i < 8; i++) { var f = [0, 1].map(function (j) { return q[0][j] * (1 - u) * (1 - v) + q[1][j] * u * (1 - v) + q[2][j] * u * v + q[3][j] * (1 - u) * v; }), a = [0, 1].map(function (j) { return (q[1][j] - q[0][j]) * (1 - v) + (q[2][j] - q[3][j]) * v; }), b = [0, 1].map(function (j) { return (q[3][j] - q[0][j]) * (1 - u) + (q[2][j] - q[1][j]) * u; }), e = [p.x - f[0], p.y - f[1]], det = a[0] * b[1] - a[1] * b[0]; u += (e[0] * b[1] - e[1] * b[0]) / det; v += (a[0] * e[1] - a[1] * e[0]) / det; }
    return u < 0 || v < 0 || u >= 1 || v >= 1 ? null : { r: Math.floor(v * D.sim.rows), c: Math.floor(u * D.sim.cols) };
  }
  function index() { var m = S.sim; if (!m.at) { m.at = new Int32Array(D.sim.rows * D.sim.cols).fill(-1); m.cells.forEach(function (c, k) { m.at[c] = k; }); } return m.at; }
  function deepestNear(c) { var g = cellAt(c), at = index(), d = 0; if (!g) return 0; for (var y = -2; y <= 2; y++) for (var x = -2; x <= 2; x++) { if (x * x + y * y > 5) continue; var k = at[(g.r + y) * D.sim.cols + g.c + x]; if (k >= 0) d = Math.max(d, S.sim.max[k] / 1000); } return d; }
  function pointInfo(ll) {
    var g = cellAt(ll), m = S.sim, k = g ? index()[g.r * D.sim.cols + g.c] : -1; if (k < 0) { pop(ll, 'Outside the city outline.'); return; } if (!m.max) return;
    var d = m.max[k] / 1000, first = m.frames.findIndex(function (f) { return f.d[k] > 300; });
    var fr = m.frames[moment()], v = flowing.unpack(fr.uv, k), sp = Math.hypot(v[0], v[1]), dn = fr.d[k] / 1000, w = wardAt(ll), deg = (Math.atan2(v[0], -v[1]) / rad + 360) % 360, say = function (x) { return x < 0.15 ? 'Under 0.15 m' : x.toFixed(1) + ' m'; };
    card(ll, 'Simulated flood', d < 0.15 ? 'Under 0.15 m' : d.toFixed(1) + ' m maximum depth', [['Over 0.3 m', first >= 0 ? 'After ' + hm(first * m.every) : 'Not reached'], ['Depth at ' + hm(fr.t), say(dn)], dn >= 0.15 && ['Speed', sp < 0.05 ? 'Under 0.05 m/s' : sp.toFixed(1) + ' m/s'], dn >= 0.15 && sp >= 0.05 && ['Flowing towards', ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(deg / 45) % 8]], w && ['Ward', w.properties.ward_no + ', ' + w.properties.ward_name]]);
  }
  var wetIds = [];
  function clearWet() { wetIds.forEach(function (i) { map.removeFeatureState({ source: 'buildings', sourceLayer: 'buildings', id: i }); }); wetIds = []; }
  var soon = 0, due = true; function markSoon() { due = true; clearTimeout(soon); soon = setTimeout(markWet, 250); }      // new building tiles arrive after the map stops
  function markWet() {                               // colour the buildings on screen that stood in more than 30 cm
    if (S.flying || !S.ready || S.tab !== 'flood' || !S.sim || !S.sim.max || map.getZoom() < 13) return; var at = index(), m = S.sim.max, seen = markWet.of === m ? markWet.seen : (markWet.of = m, markWet.seen = new Set());
    map.queryRenderedFeatures({ layers: ['bld3d'] }).forEach(function (f) { if (seen.has(f.id)) return; seen.add(f.id); var k = at[f.properties.c]; if (k >= 0 && m[k] > 300) { map.setFeatureState({ source: 'buildings', sourceLayer: 'buildings', id: f.id }, { wet: true }); wetIds.push(f.id); } });
  }
  function saveRun() { var m = S.sim, q = D.sim.inlets; save('flood-test-' + m.s.rain + 'mm-' + m.s.hours + 'h.csv', [['Hours', 'Rain mm/h', 'Rain that runs off mm/h', 'Land under water km2'].concat(q.map(function (p, i) { return 'River inflow ' + (i + 1) + (p.name ? ' ' + p.name : '') + ' m3/s (' + p.lat + ' N ' + p.lon + ' E, ' + p.km2 + ' km2)'; }))].concat(m.frames.map(function (f) { return [(f.t / 3600).toFixed(3), f.rain.toFixed(2), (f.rain * m.s.runoff / 100).toFixed(2), f.area.toFixed(3)].concat(f.flows.map(function (x) { return x.toFixed(2); })); }))); }

  /* ------------------------------------------------------------ guided tour */
  var TOUR = [
    { tab: 'water', at: '.tabs', h: 'Sections', p: 'Waterlogging, settlements, rainwater, flood simulation and saved places.' },
    { tab: 'water', at: '#places', h: 'Ranked list', p: 'Areas sorted by the number of rain events with a radar signal. Select one for details.' },
    { tab: 'water', at: '#dock', h: 'Layers', p: 'Surfaces and overlays in groups. Select a name for its source and transparency. The key is in the corner of the map.' },
    { tab: 'water', at: '#mapTools', h: 'Map tools', p: 'Full extent, measure, full screen and map image download.' },
    { tab: 'water', open: 1, at: '#panel', h: 'Details', p: 'Select a marker or any ward on the map for its figures. Details opens the full record here.' },
    { tab: 'save', at: '#parts', h: 'Rainwater', p: 'Storage in parks, recharge classes and rooftop volume.' },
    { tab: 'flood', at: '#storms', h: 'Storm', p: 'Choose a return period, the measured storm of 11 August 2025, or custom values.' },
    { tab: 'flood', at: '#run', h: 'Run', p: 'Water depth appears on the 3D map. Lines show the direction of flow. Select a point for depth and speed.' },
    { tab: 'list', at: '#panel', h: 'Saved places', p: 'Add notes, print, or export to CSV.' }];
  function welcome() {
    var o = $('overlay'), c = el('div.card', { role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'wT' }, el('h2', { id: 'wT' }, 'Quick tour'), el('p', {}, 'Nine short steps through the dashboard.'), el('div.acts', {}, el('button.btn.main', { id: 'wGo', onclick: function () { tour(0); } }, 'Start tour'), el('button.btn', { onclick: close }, 'Skip')));
    o.replaceChildren(el('div.veil.solid', {}, c)); $('wGo').focus();
  }
  function close() { store('tour', 1); $('overlay').replaceChildren(); document.removeEventListener('keydown', keys); window.removeEventListener('resize', place); S.step = null; }
  function keys(e) { if (e.key === 'Escape') close(); }
  function tour(i) {
    var t = TOUR[i], last = i === TOUR.length - 1; S.step = i; dock(t.at === '#dock' || innerWidth >= 861 && S.dock); if (S.tab !== t.tab || S.open || !t.open) { S.open = null; setTab(t.tab); } if (t.open) openArea(D.areas.features[0]);
    $('overlay').replaceChildren(el('div.veil'), el('div.hole', { id: 'hole' }), el('div.card.tourcard', { id: 'tcard', role: 'dialog', 'aria-labelledby': 'tT' }, el('div.dots', { role: 'img', 'aria-label': 'Step ' + (i + 1) + ' of ' + TOUR.length }, TOUR.map(function (_, j) { return el('i' + (j === i ? '.on' : '')); })), el('h2', { id: 'tT' }, t.h), el('p', {}, t.p), el('div.acts', {}, el('button.back', { onclick: function () { close(); setTab('water'); } }, last ? '' : 'Skip'), el('div', {}, i > 0 && el('button.btn', { onclick: function () { tour(i - 1); } }, 'Back'), el('button.btn.main', { id: 'tNext', onclick: function () { if (last) close(); else tour(i + 1); } }, last ? 'Finish' : 'Next')))));
    document.addEventListener('keydown', keys); window.addEventListener('resize', place); place(); setTimeout(place, 60); $('tNext').focus();
  }
  function place() {
    if (S.step == null) return; var a = document.querySelector(TOUR[S.step].at); if (!a) return; if (TOUR[S.step].at === '#run') a.scrollIntoView({ block: 'center' });
    var r = a.getBoundingClientRect(), g = 6, top = Math.max(r.top - g, 4), bot = Math.min(r.bottom + g, innerHeight - 4), lf = Math.max(r.left - g, 4), rt = Math.min(r.right + g, innerWidth - 4), h = $('hole').style, c = $('tcard'), w = c.offsetWidth, k = c.offsetHeight, x, y;
    h.left = lf + 'px'; h.top = top + 'px'; h.width = rt - lf + 'px'; h.height = bot - top + 'px';
    if (rt + w + 20 < innerWidth) { x = rt + 16; y = top; } else if (lf - w - 20 > 0) { x = lf - w - 16; y = bot - k; } else if (bot + k + 20 < innerHeight) { x = lf; y = bot + 16; } else { x = lf; y = top - k - 16; }
    c.style.left = Math.max(12, Math.min(x, innerWidth - w - 12)) + 'px'; c.style.top = Math.max(12, Math.min(y, innerHeight - k - 12)) + 'px';
  }

  var tall = new ResizeObserver(function () { document.documentElement.style.setProperty('--ph', foot() + 'px'); if (S.ready) frame(); }); ['player', 'progress'].forEach(function (k) { tall.observe($(k)); });
  function thumb() { var t = document.querySelector('[role=tab][aria-selected=true]'), m = document.querySelector('.tabs .thumb'); if (!t) return; m.style.width = t.offsetWidth + 'px'; m.style.transform = 'translateX(' + t.offsetLeft + 'px)'; }
  window.addEventListener('resize', function () { thumb(); if (S.ready) { frame(); legend(); } }); document.fonts.ready.then(thumb);

  /* ------------------------------------------------------------ start */
  document.querySelectorAll('[role=tab]').forEach(function (b, i, all) { b.addEventListener('click', function () { setTab(b.dataset.tab); }); b.addEventListener('keydown', function (e) { var d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d) { var n = all[(i + d + all.length) % all.length]; n.focus(); n.click(); } }); });
  document.querySelectorAll('[data-ic]').forEach(function (b) { b.prepend(icon(b.dataset.ic)); });
  $('layersBtn').onclick = $('baseBtn').onclick = function () { dock(!S.dock); }; $('dockClose').onclick = function () { dock(false); $('layersBtn').focus(); }; $('dockReset').onclick = resetLayers;
  document.addEventListener('pointerdown', function (e) { if (innerWidth < 861 && S.dock && S.step == null && !e.target.closest('#dock, #layersBtn, #mapTools')) dock(false); });
   document.addEventListener('look', function () { S.dark = document.body.classList.contains('dark'); if (lut) paint(); if (S.sim) draw(); refresh(); if (!S.open) { var y = $('panel').scrollTop; panel(); $('panel').scrollTop = y; } }); $('panel').addEventListener('scroll', function () { $('topBtn').classList.toggle('on', this.scrollTop > 240); }, { passive: true }); $('topBtn').onclick = function () { $('panel').scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); $('panel').focus({ preventScroll: true }); };
  $('tourBtn').onclick = function () { tour(0); };
  $('play').onclick = function () { if (S.playing) stop(); else play(); }; $('scrub').oninput = function () { stop(); S.view = 'now'; press(); S.t = Math.min(+this.value, S.sim.frames.length - 1); draw(); };
  $('vNow').onclick = function () { S.view = 'now'; press(); draw(); }; $('vMax').onclick = function () { if (!S.sim.max) return; stop(); S.view = 'max'; press(); draw(); };
  $('pStop').onclick = function () { end(); S.sim = null; panel(); refresh(); }; button();
  window.ddn = { fly: fly, state: S, get map() { return map; }, get flow() { return flowing; }, get rain() { return raining; }, draw: draw, stop: stop };        // for tests
  Promise.all(['city.geojson', 'areas.geojson', 'settlements.geojson', 'rasters.json', 'sim.json', 'parks.geojson', 'roofs.json', 'wards.geojson', 'drain_network.json', 'rivers.geojson', 'main_roads.geojson'].map(load)).then(function (a) {
    D = { city: a[0], areas: a[1], homes: a[2], rasters: a[3], sim: a[4], parks: a[5], roofs: a[6], wards: a[7], net: a[8], rivers: a[9], roads: { type: 'FeatureCollection', features: a[10].features.reduce(function (o, f) { return o.concat(f.geometry.type === 'GeometryCollection' ? f.geometry.geometries.filter(function (g) { return /Line/.test(g.type); }).map(function (g) { return { type: 'Feature', properties: {}, geometry: g }; }) : f); }, []) } }; var b = [999, 999, -999, -999]; JSON.stringify(D.city.features[0].geometry.coordinates).match(/\[[\d.]+,[\d.]+/g).forEach(function (s) { var c = s.slice(1).split(',').map(Number); b = [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[0]), Math.max(b[3], c[1])]; }); D.box = [[b[0], b[1]], [b[2], b[3]]];
    var h = location.hash.slice(1); S.tab = /^(water|homes|save|flood|list)$/.test(h) ? h : 'water'; $('progress').hidden = true; startMap(); setTab(S.tab); if (h === 'tour') tour(0); else if (!store('tour')) welcome();
  }).catch(function (e) { $('progress').hidden = true; $('panel').replaceChildren(el('h1', {}, 'The map data did not load'), el('p.lead', {}, 'Check the internet connection and reload the page. ' + e.message)); });
})();
