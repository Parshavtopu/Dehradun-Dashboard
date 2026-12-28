/* First page: types the title, and keeps the storm card in step with the film.
   The film is the dashboard's own 2-year simulation, one picture per 10 minutes of storm time; layers/start.json holds its figures. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, still = matchMedia('(prefers-reduced-motion: reduce)').matches, V = (document.currentScript.src.match(/\?.*/) || [''])[0];
  try { $('saved').textContent = (JSON.parse(localStorage.getItem('ddn.list')) || []).length; } catch (e) { /* private window */ }

  document.addEventListener('lang', function () { location.reload(); });      // the title is typed again in the other language
  var parts = function (w) { return window.Intl && Intl.Segmenter ? Array.from(new Intl.Segmenter('hi').segment(w), function (x) { return x.segment; }) : [w]; };      // Hindi letters stay joined
  var h = $('title'), stop = document.createElement('i'); stop.className = 'stop'; stop.setAttribute('aria-hidden', 'true');
  if (still) h.append(stop);
  else {
    h.setAttribute('aria-label', h.textContent); var letters = [], walk = document.createTreeWalker(h, NodeFilter.SHOW_TEXT), n, texts = []; while ((n = walk.nextNode())) texts.push(n);
    texts.forEach(function (t) { var f = document.createDocumentFragment(); t.data.split(/( )/).forEach(function (w) { if (w === ' ') { f.append(' '); return; } if (!w) return; var word = document.createElement('i'); word.style.cssText = 'font-style:normal;white-space:nowrap'; (/^[ -~]*$/.test(w) ? w.split('') : parts(w)).forEach(function (c) { var s = document.createElement('i'); s.style.fontStyle = 'normal'; s.className = 'off'; s.textContent = c; word.append(s); letters.push(s); }); f.append(word); }); t.replaceWith(f); });
    var i = 0; setTimeout(function next() { if (i < letters.length) { letters[i].className = ''; letters[i].after(stop); i++; setTimeout(next, 46); } }, 350);
  }

  var film = $('film'), ICON = { play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>', pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>' };
  function pick() {              // the film comes in both looks, frame for frame the same storm
    var n = 'img/start' + (document.body.classList.contains('dark') ? '' : '-light'), at = film.currentTime, run = !film.paused; film.poster = n + '.jpg'; film.src = n + (film.canPlayType('video/webm; codecs="vp9"') ? '.webm' : '.mp4');
    if (at) film.addEventListener('loadedmetadata', function () { film.currentTime = at; if (run) film.play(); }, { once: true });
  }
  pick(); document.addEventListener('look', pick);
  fetch('layers/start.json' + V).then(function (r) { return r.json(); }).then(function (d) {
    var top = Math.max.apply(null, d.rain), end = d.area.length - 1, peak = d.area.indexOf(Math.max.apply(null, d.area)), step = 3, svg = '';
    for (var k = 0; k <= end; k += step) { var y = Math.max(2, d.rain[k] / top * 34); svg += '<rect x="' + k + '" y="' + (34 - y).toFixed(1) + '" width="1.900" height="' + y.toFixed(1) + '"/>'; }
    $('rain').innerHTML = svg; $('storm').hidden = false; var bars = $('rain').children, shown = -1;      // numbers only
    function draw(t) {
      var i = Math.min(end, Math.round(t)); if (i === shown) return; shown = i; var m = i * d.every / 60, unit = document.createElement('small'); unit.textContent = ' km²'; $('km2').replaceChildren(d.area[i].toFixed(1), unit);
      $('clock').textContent = Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min'; $('at').value = i; $('at').setAttribute('aria-valuetext', $('clock').textContent); for (var j = 0; j < bars.length; j++) bars[j].classList.toggle('on', j * step <= i);
    }
    function sign() { $('filmBtn').innerHTML = film.paused ? ICON.play : ICON.pause; $('filmBtn').setAttribute('aria-label', film.paused ? 'Play' : 'Pause'); }
    function tick() { if (film.paused) return; draw(film.currentTime / film.duration * end || 0); requestAnimationFrame(tick); }
    film.onplay = function () { sign(); tick(); }; film.onpause = sign; $('filmBtn').onclick = function () { if (film.paused) film.play(); else film.pause(); };
    $('at').oninput = function () { film.pause(); film.currentTime = +this.value / end * film.duration * 0.999; draw(+this.value); };
    draw(peak); sign(); if (!still) { var p = film.play(); if (p) p.catch(sign); }      // the poster is the time of most flooding
  }).catch(function () { /* the picture and the links work without the figures */ });
})();
