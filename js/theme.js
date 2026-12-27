/* Light or dark look, the same on every page. Light until the switch is used; the choice is kept in this browser. */
(function () {
  'use strict';
  var on = false; try { on = JSON.parse(localStorage.getItem('ddn.look')) === 'dark'; } catch (e) { /* private window */ }
  function show() { document.body.classList.toggle('dark', on); var b = document.getElementById('lookBtn'); if (b) b.setAttribute('aria-checked', on); }
  show();
  document.addEventListener('DOMContentLoaded', function () {
    show(); var b = document.getElementById('lookBtn'); if (!b) return;
    b.onclick = function () { on = !on; try { localStorage.setItem('ddn.look', JSON.stringify(on ? 'dark' : 'light')); } catch (e) { /* private window */ } show(); document.dispatchEvent(new CustomEvent('look')); };
  });
})();
