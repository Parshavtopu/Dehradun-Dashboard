/* Light or dark look, the same on every page. Light until the switch is used; the choice is kept in this browser. */
(function () {
  'use strict';
  var on = false; try { on = JSON.parse(localStorage.getItem('ddn.look')) === 'dark'; } catch (e) { /* private window */ }
  function show() { document.body.classList.toggle('dark', on); var b = document.getElementById('lookBtn'); if (b) b.setAttribute('aria-checked', on); }
  show();
  document.addEventListener('DOMContentLoaded', function () {
    show(); var b = document.getElementById('lookBtn'); if (!b) return;
    var still = matchMedia('(prefers-reduced-motion: reduce)').matches, from = null, moved = false, p = 0;
    function set(v) {
      if (v === on) return; on = v; try { localStorage.setItem('ddn.look', JSON.stringify(on ? 'dark' : 'light')); } catch (e) { /* private window */ }
      b.setAttribute('aria-checked', on); var turn = function () { show(); document.dispatchEvent(new CustomEvent('look')); };
      if (still) turn(); else setTimeout(function () { if (document.startViewTransition) document.startViewTransition(turn); else turn(); }, 480);      // the slider arrives first, then the page follows
    }
    b.onclick = function () { if (moved) { moved = false; return; } set(!on); };
    b.onkeydown = function (e) { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); set(e.key === 'ArrowRight'); } };
    b.onpointerdown = function (e) { from = e.clientX; moved = false; p = on ? 1 : 0; b.setPointerCapture(e.pointerId); };
    b.onpointermove = function (e) { if (from === null) return; var d = e.clientX - from; if (!moved && Math.abs(d) < 4) return; moved = true; p = Math.max(0, Math.min(1, (on ? 1 : 0) + d / 40)); b.classList.add('drag'); b.style.setProperty('--p', p); };
    b.onpointerup = b.onpointercancel = function (e) { if (from === null) return; from = null; b.classList.remove('drag'); b.style.removeProperty('--p'); if (moved) { if (e.type === 'pointerup') set(p > 0.5); setTimeout(function () { moved = false; }, 0); } };
  });
})();
