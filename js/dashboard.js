(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, L = 'layers/';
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
  function load(u) { return fetch(L + u).then(function (r) { if (!r.ok) throw new Error('Could not load ' + u); return r.json(); }); }
  function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem('ddn.' + k)); localStorage.setItem('ddn.' + k, JSON.stringify(v)); } catch (e) { return null; } }

  var S = { tab: 'water', others: false, open: null, sat: false, picture: 'frequency', on: { streams: 1, areas: 1 }, list: store('list') || [], sim: null, view: 'now', t: 0, storm: 'two', rain: 138, hours: 12, runoff: 70, part: 'parks', harvest: 25, all: false };
  var D = {}, map, pins = [], popup;

  /* ------------------------------------------------------------ what can be shown */
  var PICTURES = [['frequency', 'Water signal after heavy rain'], ['height', 'Height above the nearest stream'], ['gather', 'Where rain water gathers'], ['slope', 'Slope of the ground'], ['elevation', 'Height of the ground'], ['buildings_share', 'How built-up the ground is'], ['landcover', 'Land cover'], ['recharge', 'Ground that could take rain in'], ['hecras', 'HEC-RAS flood depth'], ['none', 'No colour layer']];
  var THINGS = { streams: ['Rivers and streams', '#2f78d0'], areas: ['Waterlogging areas', '#8a1c06'], parks: ['Parks and grounds', '#12805c'], tanks: ['Water tanks', '#14467c', 'water_tanks'], reported: ['Places reported in news', '#5b2a86', 'reported_places'], drains: ['Storm drains (part of the city)', '#0a7a70', 'drains'], wards: ['Wards (100, present day)', '#4a5b73', 'wards'], roads: ['Main roads', '#8a6d3b', 'main_roads'], tubewells: ['Tube wells', '#0a7a70', 'tubewells'], sensors: ['Smart City sensors', '#b8326b', 'sensors'], fire: ['Fire station', '#c62828', 'fire_station'], buses: ['Bus stops', '#6b5b00', 'bus_stops'], bins: ['Waste bins', '#5d6b7a', 'waste_bins'] };
  var LEGEND_NOTE = { frequency: 'How often radar saw darker, wetter-looking ground after 8 heavy rains. Uncoloured land had no signal or could not be checked.', height: 'Low ground beside a stream floods first.', gather: 'Wetness index from the shape of the ground.', recharge: 'A first look from slope, buildings and land cover. Soil and water depth are not included yet.' };
  var DEPTH = [[0.15, [126, 200, 255]], [0.5, [64, 150, 255]], [1, [36, 92, 245]], [2, [56, 40, 214]], [3.5, [104, 22, 190]]];

  /* ------------------------------------------------------------ map */
  var esri = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  function carto(k) { return ['a', 'b', 'c'].map(function (s) { return 'https://' + s + '.basemaps.cartocdn.com/' + k + '/{z}/{x}/{y}@2x.png'; }); }
  function startMap() {
    maplibregl.addProtocol('pmtiles', new pmtiles.Protocol().tile);
    var here = new URL('.', location.href).href, osm = '© OpenStreetMap contributors © CARTO';
    var raster = function (t, a, z) { return { type: 'raster', tiles: [].concat(t), tileSize: 256, attribution: a, maxzoom: z || 19 }; };
    var src = { light: raster(carto('light_all'), osm), dark: raster(carto('dark_all'), osm), sat: raster(esri, 'Imagery © Esri, Maxar, Earthstar Geographics', 18),
      dem: { type: 'raster-dem', tiles: [here + L + 'terrain/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, minzoom: 9, maxzoom: 12, bounds: [77.88, 30.2, 78.22, 30.5] },
      buildings: { type: 'vector', url: 'pmtiles://' + here + L + 'buildings.pmtiles', attribution: 'Buildings: Google Open Buildings V3' },
      city: { type: 'geojson', data: D.city }, outside: { type: 'geojson', data: L + 'outside.geojson' }, streams: { type: 'geojson', data: L + 'streams.geojson' }, areas: { type: 'geojson', data: D.areas }, homes: { type: 'geojson', data: D.homes }, parks: { type: 'geojson', data: D.parks } };
    var ly = [{ id: 'bg', type: 'background', paint: { 'background-color': '#eef2f6' } }, { id: 'light', type: 'raster', source: 'light' }, { id: 'dark', type: 'raster', source: 'dark', layout: { visibility: 'none' } }, { id: 'sat', type: 'raster', source: 'sat', layout: { visibility: 'none' } },
      { id: 'relief', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#3b4a63', 'hillshade-highlight-color': '#ffffff' } }];
    Object.keys(D.rasters).forEach(function (k) { var b = D.rasters[k].bounds; src['p_' + k] = { type: 'image', url: L + D.rasters[k].file, coordinates: [[b[0], b[3]], [b[2], b[3]], [b[2], b[1]], [b[0], b[1]]] }; ly.push({ id: 'p_' + k, type: 'raster', source: 'p_' + k, layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.72, 'raster-resampling': 'nearest', 'raster-fade-duration': 0 } }); });
    ly.push({ id: 'bldflat', type: 'fill', source: 'buildings', 'source-layer': 'buildings', minzoom: 14, paint: { 'fill-color': '#7c889a', 'fill-opacity': 0.45 } },
      { id: 'streams', type: 'line', source: 'streams', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2f78d0', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, ['*', 0.35, ['-', ['get', 'order'], 2]], 16, ['*', 1.3, ['-', ['get', 'order'], 2]]] } },
      { id: 'outside', type: 'fill', source: 'outside', paint: { 'fill-color': '#eef2f6', 'fill-opacity': 0.6 } },
      { id: 'city', type: 'line', source: 'city', paint: { 'line-color': '#12233d', 'line-width': 2 } },
      { id: 'parkfill', type: 'fill', source: 'parks', paint: { 'fill-color': '#12805c', 'fill-opacity': 0.45 } }, { id: 'parks', type: 'line', source: 'parks', paint: { 'line-color': '#0a5a40', 'line-width': 1.8 } },
      { id: 'areafill', type: 'fill', source: 'areas', filter: ['!=', ['get', 'group'], 'dropped'], paint: { 'fill-color': '#8a1c06', 'fill-opacity': 0.12 } },
      { id: 'areas', type: 'line', source: 'areas', filter: ['!=', ['get', 'group'], 'dropped'], paint: { 'line-color': '#8a1c06', 'line-width': 2.5 } },
      { id: 'bld3d', type: 'fill-extrusion', source: 'buildings', 'source-layer': 'buildings', minzoom: 13, layout: { visibility: 'none' }, paint: { 'fill-extrusion-height': 6, 'fill-extrusion-color': ['case', ['boolean', ['feature-state', 'wet'], false], '#ff9d4d', '#c9ced6'], 'fill-extrusion-opacity': 0.96 } });
    map = new maplibregl.Map({ container: 'map', style: { version: 8, sources: src, layers: ly }, bounds: D.box, fitBoundsOptions: { padding: 30 }, maxPitch: 75, minZoom: 8.5, maxZoom: 18.5, maxBounds: innerWidth < 861 ? null : [[77.86, 30.17], [78.24, 30.53]], attributionControl: { compact: true } });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right'); map.addControl(new maplibregl.ScaleControl(), 'bottom-left');
    var pan = function (dz, north) { return function () { move('easeTo', { zoom: Math.max(8.5, Math.min(18.5, map.getZoom() + dz)), pitch: north ? 0 : map.getPitch(), bearing: north ? 0 : map.getBearing(), duration: 300 }); return map; }; };
    map.zoomIn = pan(1); map.zoomOut = pan(-1); map.resetNorthPitch = pan(0, true);      // the + - and compass buttons
    map.on('error', function () { /* a missing background tile must not stop the work: the relief shows instead */ });
    map.on('style.load', function () { S.ready = true; canvasLayer(); refresh(); });
    map.on('click', clicked); var at = document.querySelector('.maplibregl-ctrl-attrib'); if (at) { at.classList.remove('maplibregl-compact-show'); at.removeAttribute('open'); } map.on('moveend', markSoon); map.on('sourcedata', function (e) { if (e.sourceId === 'buildings') markSoon(); }); ['pointerdown', 'wheel'].forEach(function (k) { map.getCanvasContainer().addEventListener(k, function () { cancelAnimationFrame(flight); S.flying = false; }, { passive: true }); }); map.on('idle', markWet);
    ['areafill'].forEach(function (k) { map.on('mouseenter', k, function () { map.getCanvas().style.cursor = 'pointer'; }); map.on('mouseleave', k, function () { map.getCanvas().style.cursor = ''; }); });
  }
  function show(id, on) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); }
  function home() {
    var flood = S.tab === 'flood', small = innerWidth < 861, side = small ? 12 : 30;
    var pad = { top: small ? 60 : 30, left: side, right: side, bottom: flood && S.sim ? $('player').offsetHeight + 40 : side };
    map.resize(); var c = map.cameraForBounds(D.box, { padding: pad, bearing: 0 });
    if (c) move('easeTo', { center: c.center, zoom: c.zoom, pitch: flood ? 20 : 0, bearing: 0, duration: 800 });
  }

  function thing(k) {              // optional point and line layers are fetched the first time they are switched on
    var t = THINGS[k]; if (!t[2] || map.getSource('t_' + k)) return;
    map.addSource('t_' + k, { type: 'geojson', data: L + t[2] + '.geojson' });
    var line = { drains: 1.6, wards: 1.2, roads: 2.5 }[k];
    if (line) map.addLayer({ id: 't_' + k, type: 'line', source: 't_' + k, paint: { 'line-color': t[1], 'line-width': line } }, 'bld3d');
    else map.addLayer({ id: 't_' + k, type: 'circle', source: 't_' + k, paint: { 'circle-color': t[1], 'circle-radius': k === 'fire' ? 8 : k === 'reported' ? 6 : 4.5, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
  }
  function refresh() {
    if (!S.ready) return; var flood = S.tab === 'flood';
    document.body.classList.toggle('dark', flood); $('app').classList.toggle('flood', flood && !!S.sim);
    map.setPaintProperty('bg', 'background-color', flood ? '#0c1524' : '#eef2f6'); map.setPaintProperty('outside', 'fill-color', flood ? '#0a1220' : '#eef2f6');
    map.setPaintProperty('city', 'line-color', S.sat || flood ? '#ffffff' : '#12233d'); map.setPaintProperty('relief', 'hillshade-exaggeration', flood ? 0.5 : 0.35);
    map.setPaintProperty('relief', 'hillshade-highlight-color', flood ? '#41587f' : '#ffffff'); map.setPaintProperty('relief', 'hillshade-shadow-color', flood ? '#000000' : '#3b4a63'); map.setPaintProperty('relief', 'hillshade-accent-color', flood ? '#0c1524' : '#5a6b84');
    show('light', !S.sat && !flood); show('dark', !S.sat && flood); show('sat', S.sat); show('relief', !S.sat);
    var parks = !flood && (S.on.parks || S.tab === 'save' && S.part === 'parks'); show('parks', parks); show('parkfill', parks);
    PICTURES.forEach(function (p) { show('p_' + p[0], !flood && picture() === p[0]); });
    show('streams', S.on.streams && !(flood && S.sim)); show('areas', S.on.areas && !flood); show('areafill', S.on.areas && !flood);
    Object.keys(THINGS).forEach(function (k) { if (!THINGS[k][2]) return; if (S.on[k]) thing(k); show('t_' + k, !!S.on[k]); });
    show('bldflat', !flood); show('bld3d', flood); show('water', flood && !!S.sim); show('t_reported', !!S.on.reported);
    if (!flood !== !S.was3d) { S.was3d = flood; map.setTerrain(flood ? { source: 'dem', exaggeration: 1 } : null); move('easeTo', { pitch: flood ? map.getZoom() > 13 ? 55 : 20 : 0, bearing: 0, duration: 800 }); }
    $('player').hidden = !(flood && S.sim); $('satBtn').setAttribute('aria-pressed', S.sat);
    makePins(); legend(); $('count').textContent = S.list.length;
  }
  function picture() { return S.tab !== 'save' ? S.picture : S.part === 'ground' ? 'recharge' : 'none'; }
  function makePins() {
    pins.forEach(function (p) { p.remove(); }); pins = [];
    var add = function (f, cls, text, title, go) { var b = el('button.pin' + cls, { title: title, 'aria-label': title, onclick: function (e) { e.stopPropagation(); go(); } }, text); pins.push(new maplibregl.Marker({ element: b }).setLngLat(f).addTo(map)); };
    if (S.tab === 'water' || S.tab === 'list') D.areas.features.forEach(function (f) { var p = f.properties; if (p.group !== 'built' && !(S.others && p.group !== 'dropped') || S.tab === 'list' && !inList(p.name)) return; add([p.lon, p.lat], (p.events < 6 ? '.e4' : '') + (S.open === f ? '.sel' : ''), p.rank || '•', p.name, function () { openArea(f); }); });
    if (S.tab === 'save' && S.part === 'parks' || S.tab === 'list') D.parks.features.forEach(function (f, i) { var a = f.properties; if (S.tab === 'list' ? !inList(a.name) : i >= 15 && S.open !== f) return; add([a.lon, a.lat], '.park' + (S.open === f ? '.sel' : ''), S.tab === 'list' ? '•' : i + 1, a.name, function () { openPark(f); }); });
    if (S.tab === 'homes' || S.tab === 'list') D.homes.features.forEach(function (f) { if (S.tab === 'list' && !inList(f.properties.name)) return; add(f.geometry.coordinates, '.home' + (f.properties.source === 'cdp' ? '.dot' : '') + (S.open === f ? '.sel' : ''), f.properties.source === 'cdp' ? '' : '⌂', f.properties.name, function () { openHome(f); }); });
  }
  function legend() {
    var b = $('legend'), flood = S.tab === 'flood'; b.replaceChildren();
    if (innerWidth < 861) { b.append(el('button.keybtn', { 'aria-expanded': !!S.key, onclick: function () { S.key = !S.key; legend(); } }, S.key ? 'Hide key' : 'Map key')); if (!S.key) { b.hidden = flood && !S.sim || !flood && !D.rasters[picture()]; return; } }
    if (flood) { b.hidden = !S.sim; b.append(el('h2', {}, 'Water depth'), el('ul', {}, DEPTH.map(function (d, i) { return el('li', {}, el('i', { style: 'background:rgb(' + d[1] + ')' }), i === 0 ? '15 to 50 cm' : i === 1 ? '50 cm to 1 m' : i === 4 ? 'Over 3.5 m' : d[0] + ' to ' + DEPTH[i + 1][0] + ' m'); }), el('li', {}, el('i', { style: 'background:#ff9d4d' }), 'Building in deep water')), el('p.small', {}, 'Over 30 cm at some time')); return; }
    var r = D.rasters[picture()]; b.hidden = !r; if (!r) return;
    b.append(el('h2', {}, PICTURES.find(function (p) { return p[0] === picture(); })[1]), el('ul', {}, r.classes.filter(function (c) { return c.c && c.km2 >= 0.1; }).map(function (c) { return el('li', {}, el('i', { style: 'background:' + c.c }), c.label || ' '); })), (LEGEND_NOTE[picture()] || r.note) && el('p.small', {}, LEGEND_NOTE[picture()] || r.note));
  }
  function drawer() {
    var b = $('drawer'); b.replaceChildren(el('h2', {}, 'Colour the ground by'));
    PICTURES.forEach(function (p) { if (p[0] !== 'none' && !D.rasters[p[0]]) return; b.append(el('label.switch', {}, el('input', { type: 'radio', name: 'pic', checked: S.picture === p[0], onchange: function () { S.picture = p[0]; if (S.tab === 'save') setTab('water'); else refresh(); } }), p[1])); });
    b.append(el('h2', {}, 'Also show'));
    Object.keys(THINGS).forEach(function (k) { b.append(el('label.switch', {}, el('input', { type: 'checkbox', checked: !!S.on[k], onchange: function (e) { S.on[k] = e.target.checked; refresh(); } }), THINGS[k][0])); });
    b.append(el('h2', {}, 'Coming later'), ['Groundwater depth and stress', 'Sewer and water supply lines', 'Master plan land use'].map(function (x) { return el('div.later', {}, x); }), el('p.small', { style: 'margin-top:10px' }, el('a', { href: 'sources.html' }, 'Where each layer comes from')));
  }
  function clicked(e) {
    if (S.tab === 'flood') { if (S.sim) pointInfo(e.lngLat); return; }
    var pts = Object.keys(THINGS).map(function (k) { return 't_' + k; }).filter(function (k) { return map.getLayer(k) && !/drains|wards|roads/.test(k); });
    var f = pts.length && map.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: pts })[0];
    if (f) { var p = f.properties; pop(f.geometry.coordinates, el('b', {}, p.name || THINGS[f.layer.id.slice(2)][0]), el('div', {}, p.dates ? 'Reported: ' + p.dates : 'reports' in p ? 'Named in reports without a date' : THINGS[f.layer.id.slice(2)][0])); return; }
    if (S.tab === 'save' && S.part === 'roofs') { f = map.getZoom() >= 14 && map.queryRenderedFeatures(e.point, { layers: ['bldflat'] })[0]; if (f) roofInfo(e.lngLat, f.properties.m2); return; }
    f = map.queryRenderedFeatures(e.point, { layers: ['parkfill'] })[0]; if (f) { openPark(D.parks.features.find(function (x) { return x.properties.lon === f.properties.lon && x.properties.lat === f.properties.lat; })); return; }
    f = S.on.areas && map.queryRenderedFeatures(e.point, { layers: ['areafill'] })[0];
    if (f) { if (f.properties.group !== 'built') S.others = true; setTab('water', true); openArea(D.areas.features.find(function (x) { return x.properties.name === f.properties.name; })); return; }
    f = map.getLayer('t_wards') && S.on.wards && map.queryRenderedFeatures(e.point, { layers: ['t_wards'] })[0]; if (f) pop(e.lngLat, el('b', {}, 'Ward ' + f.properties.ward_no + ', ' + f.properties.ward_name));
  }
  function pop(at) { if (popup) popup.remove(); popup = new maplibregl.Popup({ maxWidth: '290px' }).setLngLat(at).setDOMContent(el.apply(null, ['div', {}].concat([].slice.call(arguments, 1)))).addTo(map); }

  /* ------------------------------------------------------------ side panel */
  function setTab(t, quiet) {
    if (popup) popup.remove(); var leave = S.tab !== t && S.open !== null; if (S.tab !== t) { S.open = null; S.all = false; } S.tab = t; history.replaceState(null, '', '#' + t);
    document.querySelectorAll('[role=tab]').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.tab === t); b.tabIndex = b.dataset.tab === t ? 0 : -1; });
    if (!quiet) panel(); refresh(); if (leave && !quiet && !S.goto && S.ready) home();
  }
  function panel() { var p = $('panel'); p.replaceChildren(); p.scrollTop = 0; ({ water: pWater, homes: pHomes, save: pSave, flood: pFlood, list: pList })[S.tab](p); }
  function ticks(n) { return el('span.ticks', { 'aria-hidden': 'true' }, [0, 1, 2, 3, 4, 5, 6, 7].map(function (i) { return el('i' + (i < n ? '.on' : '')); })); }
  function pWater(p) {
    p.append(el('h1', {}, 'Where does water collect after heavy rain?'), el('p.lead', {}, 'Places where satellite radar saw a change most often after 8 heavy rains, 2020 to 2025. Choose a place to see the details.'));
    var ul = el('ul.rows', { id: 'places' }); D.areas.features.forEach(function (f) { var a = f.properties; if (a.group === 'dropped' || a.group !== 'built' && !S.others) return;
      ul.append(el('li', {}, el('button', { onclick: function () { openArea(f); } }, el('span.n' + (a.rank ? a.events < 6 ? '.e4' : '' : '.plain'), {}, a.rank || '•'), el('b', {}, a.name), el('span.sub', {}, ticks(a.events), a.events + ' of 8 rains', a.group !== 'built' && (a.group === 'river' ? ', river bed' : ', open land'))))); });
    p.append(ul, el('label.switch', {}, el('input', { type: 'checkbox', checked: S.others, onchange: function (e) { S.others = e.target.checked; panel(); refresh(); } }), 'Also list river beds and open land (7)'),
      el('p.note', { style: 'margin-top:12px' }, 'Use this as a list of places to inspect, not as proof of flooding. It did not match news reports well when tested.'));
  }
  function facts(rows) { return el('dl.facts', {}, rows.filter(Boolean).map(function (r) { return [el('dt', {}, r[0]), el('dd', {}, r[1])]; })); }
  function back(t) { return el('button.back.noprint', { onclick: function () { S.open = null; panel(); refresh(); } }, '‹ ' + t); }
  function openArea(f) {
    S.open = f; var a = f.properties, p = $('panel'); if (S.tab !== 'water') setTab('water', true); S.open = f; p.replaceChildren(); p.scrollTop = 0;
    p.append(back('All places'), el('h1', {}, a.name), el('p.lead', {}, ticks(a.events), 'Seen after ' + a.events + ' of 8 heavy rains'), a.note && el('p.note', {}, 'Check first: ' + a.note[0].toLowerCase() + a.note.slice(1) + '.'),
      facts([['Present-day ward', a.wards], ['Buildings in the area', fmt(a.buildings)], ['Height above nearest stream', a.above_stream + ' m'], ['Slope of the ground', a.slope + '°'], ['Search area', a.ha + ' hectares'], ['Nearest place in news reports', a.reported + ', ' + dist(a.reported_m)]]),
      el('div.stack', {}, listBtn(a.name, 'Waterlogging area', a.events + ' of 8 rains, ward ' + a.wards, [a.lon, a.lat]), el('button.btn.wide', { onclick: function () { testAt([a.lon, a.lat]); } }, 'Test a flood here')),
      el('h2', {}, 'Suggested next steps'), el('ol.steps', {}, ['Visit within a few hours of the next heavy rain. Note the water depth and take photographs.', 'Check that nearby drains and culverts are clear.', 'Ask residents how often water stands and for how long.', 'If it is confirmed, keep it on your list for drainage work.'].map(function (x) { return el('li', {}, x); })));
    fly([a.lon, a.lat], 15.4); makePins(); if (innerWidth < 861) p.focus({ preventScroll: true });
  }
  function fly(at, z) { if (S.ready) move('flyTo', { center: at, zoom: z, pitch: S.tab === 'flood' ? 60 : 0, duration: 1200 }); }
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
    var h = homesSorted(), n = S.all ? h.length : 20;
    p.append(el('h1', {}, 'Which slum settlements are close to a stream?'), el('p.lead', {}, fmt(h.length) + ' places, lowest ground first. A settlement only a metre or two above a stream is the first to flood when it rises.'));
    var ul = el('ul.rows', {}); h.slice(0, n).forEach(function (f, i) { var h = f.properties; ul.append(el('li', {}, el('button', { onclick: function () { openHome(f); } }, el('span.n.plain', {}, i + 1), el('b', {}, h.name), el('span.sub', {}, height(h) + ', ' + dist(h.to_stream) + ' away')))); });
    p.append(ul, !S.all && el('button.btn.wide', { style: 'margin-top:12px', onclick: function () { S.all = true; panel(); } }, 'Show all ' + h.length), el('p.note', { style: 'margin-top:12px' }, 'Pockets come from the City Development Plan map of 2007 and may be 20 to 100 m off. Some have been upgraded since. Check on site.'));
  }
  /* ------------------------------------------------------------ save water */
  var vol = function (m3) { return m3 >= 1e7 ? (m3 / 1e7).toFixed(1) + ' crore m³' : m3 >= 1e5 ? (m3 / 1e5).toFixed(1) + ' lakh m³' : fmt(Math.round(m3)) + ' m³'; };
  function pSave(p) {
    var P = [['parks', 'Parks'], ['ground', 'Recharge'], ['roofs', 'Roofs']];
    p.append(el('h1', {}, 'Where can the city use its rain?'), el('div.seg.wide', { role: 'group', 'aria-label': 'Way to use rain', id: 'parts' }, P.map(function (x) { return el('button', { 'aria-pressed': String(S.part === x[0]), onclick: function () { S.part = x[0]; S.open = null; if (popup) popup.remove(); panel(); refresh(); } }, x[1]); })));
    ({ parks: pParks, ground: pGround, roofs: pRoofs })[S.part](p);
  }
  function pParks(p) {
    var L_ = D.parks.features, ul = el('ul.rows', { id: 'parks' });
    p.append(el('p.lead', {}, 'Parks and grounds that could hold storm water for a few hours if part of the ground were lowered by 30 cm. The best ones are large and have rain flowing towards them.'));
    L_.slice(0, S.all ? 99 : 15).forEach(function (f, i) { var a = f.properties; ul.append(el('li', {}, el('button', { onclick: function () { openPark(f); } }, el('span.n.green', {}, i + 1), el('b', {}, a.name), el('span.sub', {}, 'Could hold ' + vol(Math.min(a.hold, a.arrives)) + ', ' + a.ha + ' ha')))); });
    p.append(ul, !S.all && el('button.btn.wide', { style: 'margin-top:12px', onclick: function () { S.all = true; panel(); } }, 'Show all ' + L_.length), el('p.note', { style: 'margin-top:12px' }, 'OpenStreetMap does not show every park, and some of these belong to schools or the army. Ask the owner first.'));
  }
  function openPark(f) {
    if (S.tab !== 'save' || S.part !== 'parks') { S.part = 'parks'; setTab('save', true); } S.open = f; var a = f.properties, p = $('panel'), full = Math.min(1, a.hold / a.arrives); p.replaceChildren(); p.scrollTop = 0;
    p.append(back('All parks'), el('h1', {}, a.name), el('p.lead', {}, 'Could hold ' + vol(Math.min(a.hold, a.arrives)) + ' in a once in 2 years storm.'), a.holder && el('p.note', {}, 'This ground is inside ' + a.holder + (a.holder === 'the military' ? ' area' : '') + '. Permission is needed.'),
      facts([['Type', a.kind], ['Size', a.ha + ' hectares'], a.ward && ['Present-day ward', a.ward], ['Land that drains to it', a.uphill_ha + ' hectares'], ['Storm water arriving', vol(a.arrives)], ['Room if lowered 30 cm', vol(a.hold)], ['Share it could hold', Math.round(full * 100) + '%'], ['Slope of the ground', a.slope + '°'], ['Height above nearest stream', a.above_stream + ' m'], ['Nearest waterlogging area', a.near + ', ' + dist(a.near_m)]]),
      el('div.stack', {}, listBtn(a.name, 'Park to soak rain', 'could hold ' + vol(Math.min(a.hold, a.arrives)), [a.lon, a.lat])),
      a.by_stream && el('p.note', { style: 'margin-top:12px' }, 'A stream passes beside or through this ground. Its flow is not counted above. A flood from the stream can fill the ground first.'),
      a.slope > 5 && el('p.note', { style: 'margin-top:12px' }, 'The ground slopes. It would need steps or low bunds, and would hold less than shown.'),
      el('h2', {}, 'Suggested next steps'), el('ol.steps', {}, ['Check who owns the ground and what lies under it, such as pipes and cables.', 'Dig a small pit and time how fast water soaks in.', 'Keep paths, play areas and trees above the hollow, and give it a safe overflow to a drain.', 'Empty it within a day, so that mosquitoes cannot breed.'].map(function (x) { return el('li', {}, x); })));
    fly([a.lon, a.lat], 15.6); makePins();
  }
  function pGround(p) {
    var c = D.rasters.recharge.classes, sum = c.reduce(function (t, x) { return t + x.km2; }, 0), DO = ['Recharge pits, ponds and trenches', 'Small trenches along the contour, planted strips', 'Roof water to recharge wells, open paving', 'Check dams, gully plugs and planting', 'No building and no pits; keep it for the river'];
    p.append(el('p.lead', {}, 'Ground where rain could soak down to the wells. Rain that soaks in also keeps streets and drains clearer.'),
      el('ul.rows.plainrows', { id: 'ground' }, c.map(function (x, i) { return el('li', {}, el('span.n', { style: 'background:' + x.c + ';border-radius:6px' }), el('b', {}, x.label), el('span.sub', {}, x.km2.toFixed(1) + ' km², ' + Math.round(x.km2 / sum * 100) + '% of the city. ' + DO[i] + '.')); })),
      el('label.switch', { style: 'margin-top:12px' }, el('input', { type: 'checkbox', checked: !!S.on.tubewells, onchange: function (e) { S.on.tubewells = e.target.checked; refresh(); } }), 'Show tube wells'),
      el('h2', {}, 'What is known about the groundwater'), el('ul.b', {}, ['The ground is mostly Doon Gravel: boulders and pebbles that let water through.', 'In 2006, water stood 5 to 10 m down near the southern edge of the valley, 10 to 15 m in the middle and more than 15 m near the hills.', 'For the plains, the Central Ground Water Board suggests roof water harvesting and recharge wells.'].map(function (x) { return el('li', {}, x); })), el('p.small', {}, 'Central Ground Water Board, Dehradun district brochure, 2011.'),
      el('p.note', { style: 'margin-top:12px' }, 'This is a first look from slope, buildings and land cover. Soil tests and present-day water depth are still needed before choosing a site.'));
  }
  function pRoofs(p) {
    var R = D.roofs, out = el('output'), big = el('b.big'), ul = el('ul.rows', { id: 'roofs' });
    var get = function (ha) { return ha * 1e4 * R.monsoon_mm / 1000 * R.coefficient * S.harvest / 100; };
    p.append(el('p.lead', {}, 'Rain that falls on roofs from June to September could fill tanks or recharge wells.'),
      el('label.field', {}, el('span', {}, 'Roofs that collect rain'), out, el('input', { type: 'range', min: 5, max: 100, step: 5, value: S.harvest, oninput: function (e) { S.harvest = +e.target.value; sync(); } })), el('p.bigline', {}, big, ' in a normal monsoon'));
    var subs = R.wards.slice(0, S.all ? 99 : 15).map(function (w, i) { var t = el('span.sub'); ul.append(el('li', {}, el('button', { onclick: function () { fly([w.lon, w.lat], 14.6); } }, el('span.n.plain', {}, i + 1), el('b', {}, 'Ward ' + w.ward + ', ' + w.name), t))); return [t, w]; });
    function sync() { out.textContent = S.harvest + '%'; big.textContent = vol(get(R.roof_ha)); subs.forEach(function (x) { x[0].textContent = vol(get(x[1].roof_ha)) + ' from ' + fmt(x[1].buildings) + ' buildings'; }); } sync();
    p.append(el('h2', {}, 'Wards with the most roof'), ul, !S.all && el('button.btn.wide', { style: 'margin-top:12px', onclick: function () { S.all = true; panel(); } }, 'Show all ' + R.wards.length), el('p.small', { style: 'margin-top:12px' }, 'Zoom in and touch a building to see what its own roof could collect.'),
      el('p.note', { style: 'margin-top:12px' }, 'Uses ' + fmt(R.roof_ha) + ' ha of roof, ' + fmt(R.monsoon_mm) + ' mm of rain (CHIRPS average, 1998 to 2025) and assumes 80% reaches the tank. Only the part of each ward inside the city outline is counted.'));
  }
  function roofInfo(at, m2) { var R = D.roofs, m3 = m2 * R.monsoon_mm / 1000 * R.coefficient; pop(at, el('b', {}, 'Roof of about ' + fmt(m2) + ' m²'), el('div', {}, 'Could collect about ' + fmt(Math.round(m3 / 5) * 5) + ' m³ (' + fmt(Math.round(m3 / 5) * 5000) + ' litres) from June to September.')); }
  function height(h) { return h.above_stream < 0.5 ? 'Level with a stream' : h.above_stream + ' m above a stream'; }
  function homesSorted() { return D.homes.features.slice().sort(function (a, b) { return a.properties.above_stream - b.properties.above_stream || a.properties.to_stream - b.properties.to_stream; }); }
  function openHome(f) {
    var h = f.properties, p = $('panel'); if (S.tab !== 'homes') setTab('homes', true); S.open = f; p.replaceChildren(); p.scrollTop = 0; var w = S.sim && S.sim.max ? deepestNear(f.geometry.coordinates) : null;
    p.append(back('All settlements'), el('h1', {}, h.name), el('p.lead', {}, height(h)),
      facts([['Height above nearest stream', h.above_stream + ' m'], ['Distance to a mapped stream', dist(h.to_stream)], ['Position from', h.source === 'cdp' ? 'City Development Plan, 2007 map' : 'Site visit by the author'], h.mp && ['In the Master Plan 2041 slum list', 'Yes, no. ' + h.mp], ['Water signal within 100 m', h.events == null ? 'Not checked' : h.events + ' of 8 rains'], ['Nearest waterlogging area', h.near + ', ' + dist(h.near_m)], ['In your last flood test', w == null ? 'No test run yet' : w < 0.15 ? 'Under 15 cm of water' : 'Up to ' + w.toFixed(1) + ' m of water within 60 m']]),
      el('div.stack', {}, listBtn(h.name, 'Slum settlement', height(h), f.geometry.coordinates), el('button.btn.wide', { onclick: function () { testAt(f.geometry.coordinates); } }, 'Test a flood here')),
      el('h2', {}, 'Suggested next steps'), el('ol.steps', {}, ['Confirm the position and the number of homes on site.', 'Mark the homes nearest the bank and the way out to higher ground.', 'Check who warns residents when the river rises.'].map(function (x) { return el('li', {}, x); })));
    fly(f.geometry.coordinates, 15.6); makePins();
  }
  function testAt(c) { S.goto = c; setTab('flood'); if (S.sim) fly(c, 16); }
  function inList(n) { return S.list.some(function (x) { return x.name === n; }); }
  function listBtn(name, kind, why, at) {
    var b = el('button.btn.main.wide', { onclick: function () { if (inList(name)) S.list = S.list.filter(function (x) { return x.name !== name; }); else S.list.push({ name: name, kind: kind, why: why, at: at, note: '' }); store('list', S.list); say(); $('count').textContent = S.list.length; } });
    function say() { b.textContent = inList(name) ? 'Remove from my list' : 'Add to my list'; } say(); return b;
  }
  function pList(p) {
    p.append(el('h1', {}, 'My list'), el('p.lead', {}, S.list.length ? 'Places you chose for inspection or work. Write a note for each, then print or save the list.' : 'Nothing here yet. Open a place, settlement or park and choose Add to my list.'));
    if (!S.list.length) { p.append(el('button.btn', { onclick: function () { setTab('water'); } }, 'See waterlogging places')); return; }
    S.list.forEach(function (x, i) { p.append(el('section', { style: 'border-top:1px solid var(--line);padding:12px 0' }, el('b', {}, (i + 1) + '. ' + x.name), el('p.small', {}, x.kind + '. ' + x.why), el('label', {}, el('span.small', {}, 'Note'), el('textarea', { rows: 2, value: x.note, style: 'width:100%;border:1px solid var(--line);border-radius:6px;padding:8px;background:var(--surface)', oninput: function (e) { x.note = e.target.value; store('list', S.list); } })), el('div.noprint', { style: 'display:flex;gap:8px;margin-top:4px' }, el('button.btn', { onclick: function () { fly(x.at, 15.5); } }, 'Show on map'), el('button.btn', { onclick: function () { S.list.splice(i, 1); store('list', S.list); panel(); refresh(); } }, 'Remove')))); });
    p.append(el('div.stack.noprint', { style: 'margin-top:14px' }, el('button.btn.main.wide', { onclick: function () { print(); } }, 'Print the list'), el('button.btn.wide', { onclick: function () { save('dehradun-places.csv', [['Place', 'Type', 'Reason', 'Longitude', 'Latitude', 'Note']].concat(S.list.map(function (x) { return [x.name, x.kind, x.why, x.at[0], x.at[1], x.note]; }))); } }, 'Save for Excel (CSV)')), el('p.small', { style: 'margin-top:12px' }, 'The list is kept only in this browser.'));
  }
  function save(name, rows) { var a = el('a', { href: URL.createObjectURL(new Blob(['\ufeff' + rows.map(function (r) { return r.map(function (v) { v = String(v == null ? '' : v); if (/^[=+@]|^-\D/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n')], { type: 'text/csv' })), download: name }); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000); }

  /* ------------------------------------------------------------ flood test */
  // Totals come from layers/storms.json (tools/chirps_storms.py): largest one-day rain of each year, CHIRPS v3.0, 1998 to 2025.
  var STORMS = { two: ['Once in 2 years', 138, 12, '138 mm in 12 hours. Rain like this comes in about half of all years.'], ten: ['Once in 10 years', 191, 12, '191 mm in 12 hours.'], twentyfive: ['Once in 25 years', 218, 12, '218 mm in 12 hours. A rare, very large storm.'], aug: ['11 August 2025, measured', 121, 12, '121 mm in 12 hours at the Dehradun station.'], own: ['My own storm', null, null, 'Set the rain below.'] };
  function pFlood(p) {
    p.append(el('h1', {}, 'What happens in a big storm?'), el('p.lead', {}, 'Choose a storm. The computer lets the rain run over the shape of the ground and shows where rivers and nalas rise.'));
    var out = {}, box = el('div.storms', { role: 'radiogroup', 'aria-label': 'Storm', id: 'storms' }), own = el('div', { hidden: S.storm !== 'own' });
    Object.keys(STORMS).forEach(function (k) { var s = STORMS[k]; box.append(el('label', {}, el('input', { type: 'radio', name: 'storm', checked: S.storm === k, onchange: function () { S.storm = k; if (s[1]) { S.rain = s[1]; S.hours = s[2]; } own.hidden = k !== 'own'; sync(); } }), el('b', {}, s[0]), el('span', {}, s[3]))); });
    function field(k, text, min, max, step, unit) { var o = out[k] = [el('output'), el('input', { type: 'range', min: min, max: max, step: step, value: S[k], oninput: function (e) { S[k] = +e.target.value; sync(); } }), unit]; return el('label.field', {}, el('span', {}, text), o[0], o[1]); }
    function sync() { Object.keys(out).forEach(function (k) { out[k][0].textContent = S[k] + out[k][2]; out[k][1].value = S[k]; }); }
    own.append(el('div', { style: 'height:14px' }), field('rain', 'Total rain', 20, 300, 5, ' mm'), field('hours', 'Falls over', 1, 24, 1, ' h'));
    p.append(box, own, el('details', {}, el('summary', {}, 'More settings'), field('runoff', 'Rain that runs off the ground', 30, 100, 5, '%'), el('p.small', {}, 'The rest soaks in. 70% is an assumption for a built-up city on wet ground, not a measured value.')),
      el('button.btn.main.wide', { id: 'run', onclick: run, disabled: S.busy }, S.sim ? 'Run again' : 'Run the flood test'),
      el('p.small', { style: 'margin-top:10px' }, 'Takes about ' + (S.fast ? 'a minute' : 'half a minute to a minute') + ' on a laptop.'));
    if (S.sim && S.sim.max) result(p);
    p.append(el('p.note', { style: 'margin-top:18px' }, 'This is a first check, not a design study. It uses 30 m ground heights and leaves out drains, bridges, walls and flood banks, and it has not been compared with a measured flood. Do not use the depths for design.'),
      el('h2', {}, 'For engineers: HEC-RAS'), el('p.small', {}, 'This page solves simplified 2D flow equations in the browser. It is not HEC-RAS. Download the terrain, 2D area, roughness and river inflow points to build the full HEC-RAS 2D model.'),
      el('div.stack', { style: 'margin-top:10px' }, el('a.btn.wide', { href: 'hecras.html' }, 'How to run it in HEC-RAS'), el('a.btn.wide', { href: L + 'dehradun_hecras_inputs.zip', download: true }, 'Download HEC-RAS inputs'), S.sim && S.sim.max && el('button.btn.wide', { onclick: saveRun }, 'Save rain and river flow (CSV)')));
    sync();
  }
  function result(p) {
    var m = S.sim, s = m.s, near = homesSorted().map(function (f) { return [f, deepestNear(f.geometry.coordinates)]; }).filter(function (x) { return x[1] >= 0.3; }).sort(function (a, b) { return b[1] - a[1]; });
    p.append(el('h2', {}, 'Result for ' + s.rain + ' mm in ' + s.hours + ' hours'), facts([['Most land under water at one time', Math.max.apply(null, m.frames.map(function (f) { return f.area; })).toFixed(1) + ' km²'], ['Buildings reached by water over 30 cm', 'about ' + fmt(Math.round(m.buildings / 100) * 100)], ['Settlements with over 30 cm within 60 m', near.length + ' of ' + D.homes.features.length]]));
    if (near.length) p.append(el('ul.rows', {}, near.slice(0, 8).map(function (x) { return el('li', {}, el('button', { onclick: function () { fly(x[0].geometry.coordinates, 16); } }, el('span.n.plain', {}, '⌂'), el('b', {}, x[0].properties.name), el('span.sub', {}, 'Up to ' + x[1].toFixed(1) + ' m close by'))); })));
    p.append(el('h2', {}, 'Look closer'), el('div.stack', {}, [['Rispana Bridge', [78.057023, 30.295023]], ['River south of GMS Road', [78.0165, 30.2999]], ['Doon University', [78.0465, 30.2665]]].map(function (x) { return el('button.btn.wide', { onclick: function () { fly(x[1], 16); } }, x[0]); })));
  }
  var worker, SC = 3, cv, cx, img, px, lut, grid;
  function canvasLayer() {
    var m = D.sim; cv = el('canvas', { width: m.cols * SC, height: m.rows * SC }); cx = cv.getContext('2d'); img = cx.createImageData(cv.width, cv.height); px = new Uint32Array(img.data.buffer); grid = new Float32Array(m.rows * m.cols);
    lut = new Uint32Array(500); for (var i = 0; i < 500; i++) { var h = i / 100, k = 0; while (k < DEPTH.length - 1 && h >= DEPTH[k + 1][0]) k++; var a = DEPTH[k], b = DEPTH[Math.min(k + 1, DEPTH.length - 1)], f = b === a ? 0 : Math.max(0, (h - a[0]) / (b[0] - a[0])), c = [0, 1, 2].map(function (j) { return Math.round(a[1][j] + (b[1][j] - a[1][j]) * f * 0.6); }); lut[i] = h < 0.15 ? 0 : (235 << 24 | c[2] << 16 | c[1] << 8 | c[0]) >>> 0; }
    map.addSource('water', { type: 'canvas', canvas: cv, coordinates: m.corners, animate: false }); map.addLayer({ id: 'water', type: 'raster', source: 'water', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0 } }, 'streams');
  }
  function draw() {
    var m = S.sim; if (!m || !m.frames.length) return; var W = D.sim.cols, n = m.cells.length, k, a, b, f, w2 = W * SC;
    if (S.view === 'max' && m.max) for (k = 0; k < n; k++) grid[m.cells[k]] = m.max[k] / 1000;
    else { var i = Math.min(Math.floor(S.t), m.frames.length - 1); a = m.frames[i].d; b = m.frames[Math.min(i + 1, m.frames.length - 1)].d; f = S.t - i; for (k = 0; k < n; k++) grid[m.cells[k]] = (a[k] + (b[k] - a[k]) * f) / 1000; }
    px.fill(0);
    for (k = 0; k < n; k++) {                       // smooth between cell centres so 30 m squares do not show
      var c = m.cells[k], h0 = grid[c], h1 = grid[c + 1], h2 = grid[c + W], h3 = grid[c + W + 1]; if (h0 < 0.15 && h1 < 0.15 && h2 < 0.15 && h3 < 0.15) continue;
      var o = (Math.floor(c / W) * SC + 1) * w2 + (c % W) * SC + 1;
      for (var y = 0; y < SC; y++) for (var x = 0; x < SC; x++) { var u = x / SC, v = y / SC, w0 = h0 < 0.15 ? 0 : (1 - u) * (1 - v), w1 = h1 < 0.15 ? 0 : u * (1 - v), w3 = h2 < 0.15 ? 0 : (1 - u) * v, w4 = h3 < 0.15 ? 0 : u * v, ws = w0 + w1 + w3 + w4; if (ws < 0.4) continue; var h = (h0 * w0 + h1 * w1 + h2 * w3 + h3 * w4) / ws; px[o + y * w2 + x] = lut[h > 4.99 ? 499 : h * 100 | 0]; }
    }
    // the 3D ground keeps old pictures unless told to drop them
    cx.putImageData(img, 0, 0); var s = map.getSource('water'), tm = map.terrain && (map.terrain.tileManager || map.terrain.sourceCache); s.play(); if (tm && tm.freeRtt) tm.freeRtt(); map.triggerRepaint(); clearTimeout(draw.t); draw.t = setTimeout(function () { s.pause(); }, 400); stats();
  }
  function stats() {
    var m = S.sim, i = Math.min(Math.round(S.t), m.frames.length - 1), f = m.frames[i], pk = S.view === 'max' && m.max;
    $('sT').textContent = pk ? 'Whole storm' : hm(S.t * m.every); $('sA').textContent = (pk ? wetMax() : f.area).toFixed(1) + ' km²'; $('sD').textContent = (pk ? Math.max.apply(null, m.frames.map(function (x) { return x.deep; })) : f.deep).toFixed(1) + ' m'; $('sB').textContent = 'about ' + fmt(Math.round((pk ? m.buildings : f.buildings) / 100) * 100);
    $('scrub').value = S.t; var c = $('cursor'); if (c) { var x = S.t / (m.total - 1) * 1000; c.setAttribute('x1', x); c.setAttribute('x2', x); }
  }
  function wetMax() { var m = S.sim; if (!m.wet) { m.wet = 0; for (var k = 0; k < m.max.length; k++) if (m.max[k] > 150) m.wet++; m.wet *= D.sim.cell * D.sim.cell / 1e6; } return m.wet; }
  function chart() {
    var m = S.sim, s = '', n = m.total - 1, w = 1000 / n, top = 2 * m.s.rain / m.s.hours, am = Math.max(0.5, Math.max.apply(null, m.frames.map(function (f) { return f.area; }))) * 1.1;
    m.frames.forEach(function (f, i) { var h = f.rain / top * 26; if (h > 0) s += '<rect x="' + (i * w - w / 2).toFixed(1) + '" y="0" width="' + Math.max(1, w - 1).toFixed(1) + '" height="' + h.toFixed(1) + '" fill="#6fb3ff" opacity=".7"/>'; });
    s += '<polyline fill="none" stroke="#fff" stroke-width="2" vector-effect="non-scaling-stroke" points="' + m.frames.map(function (f, i) { return (i * w).toFixed(1) + ',' + (53 - f.area / am * 44).toFixed(1); }).join(' ') + '"/><line id="cursor" y1="0" y2="54" stroke="#ff9d4d" stroke-width="2" vector-effect="non-scaling-stroke"/>';
    $('chart').innerHTML = s;                        // numbers only
  }
  function run() {
    if (S.busy) return; stop(); if (worker) worker.terminate(); worker = new Worker('js/flood-worker.js'); S.busy = true; clearWet();
    var s = { rain: S.rain, hours: S.hours, runoff: S.runoff }; $('progress').hidden = false; $('pText').textContent = 'Preparing the ground'; $('pBar').value = 0; $('run').disabled = true;
    worker.onmessage = function (e) {
      var d = e.data;
      if (d.type === 'start') { S.sim = { s: s, cells: d.cells, total: d.frames, every: d.every, frames: [] }; S.view = 'now'; press(); $('scrub').max = d.frames - 1; $('tEnd').textContent = hm((d.frames - 1) * d.every); grid.fill(0); refresh(); if (S.goto) { fly(S.goto, 16); S.goto = null; } else home(); }
      else if (d.type === 'frame') { S.sim.frames.push(d); S.t = S.sim.frames.length - 1; $('pBar').value = S.sim.frames.length / S.sim.total; $('pText').textContent = 'Calculating: ' + hm(d.t) + ' of storm time'; if (S.sim.frames.length % 2) { draw(); chart(); stats(); } }
      else if (d.type === 'done') { S.sim.max = d.max; S.sim.buildings = d.buildings; S.sim.error = d.error; end(); chart(); S.t = 0; if (S.tab === 'flood') { panel(); play(); } markWet(); }
      else { end(); pop(map.getCenter(), el('b', {}, 'The flood test could not start.'), el('div', {}, 'Reload the page and try again. If it still fails, use a recent version of Chrome, Edge or Firefox.')); }
    };
    worker.onerror = function () { worker.onmessage({ data: { type: 'fail' } }); };
    worker.postMessage({ rainMm: s.rain, hours: s.hours, runoff: s.runoff / 100, lagH: 1, after: 3 });
  }
  function end() { S.busy = false; $('progress').hidden = true; if (worker) worker.terminate(); worker = null; if ($('run')) $('run').disabled = false; }
  var ICON = { play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3l15 9-15 9z"/></svg>', pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h5v18H5zM14 3h5v18h-5z"/></svg>' };
  function button() { $('play').innerHTML = S.playing ? ICON.pause : ICON.play; $('play').setAttribute('aria-label', S.playing ? 'Pause' : 'Play'); }
  function stop() { S.playing = false; button(); }
  function play() {
    if (!S.sim || !S.sim.max) return; if (S.t >= S.sim.total - 1.01) S.t = 0; S.view = 'now'; press(); S.playing = true; button(); var last = performance.now(), per = Math.max(110, 14000 / S.sim.total);
    (function tick(now) { if (!S.playing || S.tab !== 'flood') { stop(); return; } var dt = (now || last) - last; if (dt > 45) { S.t = Math.min(S.sim.total - 1, S.t + dt / per); last = now; draw(); if (S.t >= S.sim.total - 1) { stop(); return; } } requestAnimationFrame(tick); })();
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
    pop(ll, el('b', {}, d < 0.15 ? 'Under 15 cm of water' : 'Up to ' + d.toFixed(1) + ' m of water'), el('div', {}, first >= 0 ? 'Passes 30 cm about ' + hm(first * m.every) + ' after the rain begins.' : 'Stays under 30 cm in this storm.'));
  }
  var wetIds = [];
  function clearWet() { wetIds.forEach(function (i) { map.removeFeatureState({ source: 'buildings', sourceLayer: 'buildings', id: i }); }); wetIds = []; }
  var soon = 0; function markSoon() { clearTimeout(soon); soon = setTimeout(markWet, 250); }      // new building tiles arrive after the map stops
  function markWet() {                               // colour the buildings on screen that stood in more than 30 cm
    if (S.flying || !S.ready || S.tab !== 'flood' || !S.sim || !S.sim.max || map.getZoom() < 13) return; var at = index(), m = S.sim.max, seen = markWet.of === m ? markWet.seen : (markWet.of = m, markWet.seen = new Set());
    map.queryRenderedFeatures({ layers: ['bld3d'] }).forEach(function (f) { if (seen.has(f.id)) return; seen.add(f.id); var k = at[f.properties.c]; if (k >= 0 && m[k] > 300) { map.setFeatureState({ source: 'buildings', sourceLayer: 'buildings', id: f.id }, { wet: true }); wetIds.push(f.id); } });
  }
  function saveRun() { var m = S.sim, q = D.sim.inlets; save('flood-test-' + m.s.rain + 'mm-' + m.s.hours + 'h.csv', [['Hours', 'Rain mm/h', 'Rain that runs off mm/h', 'Land under water km2'].concat(q.map(function (p, i) { return 'River inflow ' + (i + 1) + (p.name ? ' ' + p.name : '') + ' m3/s (' + p.lat + ' N ' + p.lon + ' E, ' + p.km2 + ' km2)'; }))].concat(m.frames.map(function (f) { return [(f.t / 3600).toFixed(3), f.rain.toFixed(2), (f.rain * m.s.runoff / 100).toFixed(2), f.area.toFixed(3)].concat(f.flows.map(function (x) { return x.toFixed(2); })); }))); }

  /* ------------------------------------------------------------ guided tour */
  var TOUR = [
    { tab: 'water', at: '.tabs', h: 'Start with a question', p: 'Each button answers one question: where water collects, which settlements are close to a stream, where rain can be saved, and what a big storm would do.' },
    { tab: 'water', at: '#places', h: 'Read the list', p: 'The first place had a water signal after the most heavy rains. The small squares show how many of the 8 rains. Choose a place to open it.' },
    { tab: 'water', at: '#legend', h: 'Read the map', p: 'Darker colour means the signal came back more often. Use Map layers to colour the ground in other ways, for example by height above a stream.' },
    { tab: 'water', open: 1, at: '#panel', h: 'Decide on a place', p: 'Read the facts and the warning, then choose Add to my list. Do a site visit before you spend money on works.' },
    { tab: 'save', at: '#parts', h: 'Find ways to use the rain', p: 'Parks can hold storm water for a few hours. Open ground can let it soak down to the wells. Roofs can collect it. Choose one to see where.' },
    { tab: 'flood', at: '#storms', h: 'Choose a storm', p: 'Rain that comes once in 2 years is common. Once in 25 years is rare. You can also use the measured rain of 11 August 2025, or set your own.' },
    { tab: 'flood', at: '#run', h: 'Run the flood test', p: 'Water appears on the map as the computer works. Then play it back, zoom in to see 3D buildings, and touch the map to read the depth. Orange buildings stood in more than 30 cm.' },
    { tab: 'list', at: '#panel', h: 'Print your list', p: 'Your chosen places wait here. Add notes, then print the list or save it for Excel.' },
    { tab: 'water', at: '#infoBtn', h: 'Check the sources', p: 'The i button explains where every layer comes from, its date, and what it cannot tell you.' }];
  function welcome() {
    var o = $('overlay'), c = el('div.card', { role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'wT' }, el('h2', { id: 'wT' }, 'Do you want a short tutorial?'), el('p', {}, 'Nine steps show how to read the map, decide on places, find ways to save rain and run a flood test. It takes about two minutes.'), el('div.acts', {}, el('button.btn.main', { id: 'wGo', onclick: function () { tour(0); } }, 'Show me how'), el('button.btn', { onclick: close }, 'Skip')));
    o.replaceChildren(el('div.veil.solid', {}, c)); $('wGo').focus();
  }
  function close() { store('tour', 1); $('overlay').replaceChildren(); document.removeEventListener('keydown', keys); window.removeEventListener('resize', place); S.step = null; }
  function keys(e) { if (e.key === 'Escape') close(); }
  function tour(i) {
    var t = TOUR[i], last = i === TOUR.length - 1; S.step = i; $('drawer').hidden = true; $('layersBtn').setAttribute('aria-expanded', false); if (S.tab !== t.tab || S.open || !t.open) { S.open = null; setTab(t.tab); } if (t.open) openArea(D.areas.features[0]);
    $('overlay').replaceChildren(el('div.veil'), el('div.hole', { id: 'hole' }), el('div.card.tourcard', { id: 'tcard', role: 'dialog', 'aria-labelledby': 'tT' }, el('p.small', {}, 'Step ' + (i + 1) + ' of ' + TOUR.length), el('h2', { id: 'tT' }, t.h), el('p', {}, t.p), el('div.acts', {}, el('button.back', { onclick: function () { close(); setTab('water'); } }, last ? '' : 'Skip'), el('div', {}, i > 0 && el('button.btn', { onclick: function () { tour(i - 1); } }, 'Back'), el('button.btn.main', { id: 'tNext', onclick: function () { if (last) close(); else tour(i + 1); } }, last ? 'Finish' : 'Next')))));
    document.addEventListener('keydown', keys); window.addEventListener('resize', place); place(); setTimeout(place, 60); $('tNext').focus();
  }
  function place() {
    if (S.step == null) return; var a = document.querySelector(TOUR[S.step].at); if (!a) return; if (TOUR[S.step].at === '#run') a.scrollIntoView({ block: 'center' });
    var r = a.getBoundingClientRect(), g = 6, top = Math.max(r.top - g, 4), bot = Math.min(r.bottom + g, innerHeight - 4), lf = Math.max(r.left - g, 4), rt = Math.min(r.right + g, innerWidth - 4), h = $('hole').style, c = $('tcard'), w = c.offsetWidth, k = c.offsetHeight, x, y;
    h.left = lf + 'px'; h.top = top + 'px'; h.width = rt - lf + 'px'; h.height = bot - top + 'px';
    if (rt + w + 20 < innerWidth) { x = rt + 16; y = top; } else if (lf - w - 20 > 0) { x = lf - w - 16; y = bot - k; } else if (bot + k + 20 < innerHeight) { x = lf; y = bot + 16; } else { x = lf; y = top - k - 16; }
    c.style.left = Math.max(12, Math.min(x, innerWidth - w - 12)) + 'px'; c.style.top = Math.max(12, Math.min(y, innerHeight - k - 12)) + 'px';
  }

  new ResizeObserver(function () { document.documentElement.style.setProperty('--ph', $('player').offsetHeight + 'px'); }).observe($('player'));

  /* ------------------------------------------------------------ start */
  document.querySelectorAll('[role=tab]').forEach(function (b, i, all) { b.addEventListener('click', function () { setTab(b.dataset.tab); }); b.addEventListener('keydown', function (e) { var d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { var n = all[(i + d + all.length) % all.length]; n.focus(); n.click(); } }); });
  $('layersBtn').onclick = function () { var d = $('drawer'); d.hidden = !d.hidden; this.setAttribute('aria-expanded', !d.hidden); if (!d.hidden) drawer(); };
  $('satBtn').onclick = function () { S.sat = !S.sat; refresh(); }; $('homeBtn').onclick = home; $('tourBtn').onclick = function () { tour(0); };
  $('play').onclick = function () { if (S.playing) stop(); else play(); }; $('scrub').oninput = function () { stop(); S.view = 'now'; press(); S.t = Math.min(+this.value, S.sim.frames.length - 1); draw(); };
  $('vNow').onclick = function () { S.view = 'now'; press(); draw(); }; $('vMax').onclick = function () { if (!S.sim.max) return; stop(); S.view = 'max'; press(); draw(); };
  $('pStop').onclick = function () { end(); S.sim = null; panel(); refresh(); }; button();
  window.ddn = { fly: fly, state: S, get map() { return map; }, draw: draw, stop: stop };        // for tests
  Promise.all(['city.geojson', 'areas.geojson', 'settlements.geojson', 'rasters.json', 'sim.json', 'parks.geojson', 'roofs.json'].map(load)).then(function (a) {
    D = { city: a[0], areas: a[1], homes: a[2], rasters: a[3], sim: a[4], parks: a[5], roofs: a[6] }; var b = [999, 999, -999, -999]; JSON.stringify(D.city.features[0].geometry.coordinates).match(/\[[\d.]+,[\d.]+/g).forEach(function (s) { var c = s.slice(1).split(',').map(Number); b = [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[0]), Math.max(b[3], c[1])]; }); D.box = [[b[0], b[1]], [b[2], b[3]]];
    var h = location.hash.slice(1); S.tab = /^(water|homes|save|flood|list)$/.test(h) ? h : 'water'; startMap(); setTab(S.tab); if (h === 'tour') tour(0); else if (!store('tour')) welcome();
  }).catch(function (e) { $('panel').replaceChildren(el('h1', {}, 'The map data did not load'), el('p.lead', {}, 'Check the internet connection and reload the page. ' + e.message)); });
})();
