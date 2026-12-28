/* A small notice with a Reload button, shown when a newer version of the site was published while this page was open,
   or when the map stopped and did not come back. Nothing reloads by itself, because a reload clears a finished simulation. */
(function () {
  'use strict';
  var mine = (document.currentScript.src.match(/\?v=\w+/) || [''])[0], bar = null, last = Date.now();
  function show(text) {
    if (bar) { if (bar.hidden) { bar.firstChild.textContent = text; bar.hidden = false; } return; }
    var p = document.createElement('span'), go = document.createElement('button'), x = document.createElement('button'); bar = document.createElement('div'); bar.className = 'fresh'; bar.setAttribute('role', 'status');
    p.textContent = text; go.className = 'btn main'; go.textContent = 'Reload'; go.onclick = function () { location.reload(); }; x.className = 'btn quiet'; x.textContent = 'Later'; x.onclick = function () { bar.hidden = true; }; bar.append(p, go, x); document.body.append(bar);
  }
  function look() {
    if (!mine || document.visibilityState !== 'visible' || Date.now() - last < 60000) return; last = Date.now();
    fetch(location.pathname, { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) { var m = /js\/fresh\.js(\?v=\w+)/.exec(t); if (m && m[1] !== mine) show('New version ready'); }).catch(function () { /* no connection: ask again later */ });
  }
  document.addEventListener('visibilitychange', look); setInterval(look, 300000);
  document.addEventListener('stuck', function () { show('The map has stopped'); });
})();
