/* English or Hindi on the first page, the dashboard and the ward summary. The pages are written in English; js/hindi.js holds the Hindi.
   Every text that appears is looked up there, also text that changes later. Names of places, and anything not in the list, stay as they are.
   Figures keep the digits 0 to 9. The choice is kept in this browser.
   A browser's own page translator (Edge, Chrome) would undo each text and be undone in turn, without end. The pages ask not to be translated;
   if one works on them anyway, this file stops changing texts until the language button is pressed. */
(function () {
  'use strict';
  var on = false, was = new WeakMap(), attrs = ['title', 'aria-label', 'alt', 'aria-valuetext', 'placeholder'], H = window.HINDI, memo = {}, held = false, since = 0, count = 0;
  try { on = JSON.parse(localStorage.getItem('ddn.lang')) === 'hi'; } catch (e) { /* private window */ }
  function whole(s) {      // a known text, or a known pattern such as "Ward 12"
    if (Object.prototype.hasOwnProperty.call(H.words, s)) return H.words[s];
    for (var i = 0; i < H.rules.length; i++) { var m = H.rules[i][0].exec(s); if (m) return H.rules[i][1].replace(/\$(\d)/g, function (x, n) { return find(m[n] || ''); }); }
    return null;
  }
  function find(s) {
    if (!/[A-Za-z]/.test(s)) return s; if (memo[s] !== undefined) return memo[s];
    var t = s.trim().replace(/\u00a0/g, ' '), r = whole(t); if (r === null && /[^.]\.$/.test(t)) { r = whole(t.slice(0, -1)); if (r !== null) r += '।'; }
    if (r === null) {      // sentence by sentence, then the parts between commas
      var k = t.split(/(\. (?=[A-Z0-9]))/), cut = k.length > 1 && !k.some(function (p, i) { return i % 2 && !/[a-z0-9%]{2}$/.test(k[i - 1]); }); if (!cut) k = t.split(/(; |: )/); if (k.length < 2) k = t.split(/(, )/);
      r = k.length > 1 ? k.map(function (p, i) { return i % 2 ? cut ? '। ' : p : find(p); }).join('') : t;
    }
    if (Object.keys(memo).length > 4000) memo = {}; return memo[s] = /^\s/.test(s) || /\s$/.test(s) ? /^\s*/.exec(s)[0] + r + /\s*$/.exec(s)[0] : r;
  }
  function put(n, k, get, set) {      // k: 'text' or the name of an attribute
    var v = get(); if (!v || !on && !was.has(n)) return; var m = was.get(n) || {}, q = m[k];
    if (q && v === q[1]) { if (!on) { set(q[0]); delete m[k]; } return; }
    if (!on) return; var t = find(v); if (t !== v) { m[k] = [v, t]; was.set(n, m); set(t); }
  }
  function busy(n) {      // true when a translator is at work: its marks on the text, or far more changes in two seconds than this page makes
    if (held) return true; var p = n.parentNode, now = Date.now(); if (now - since > 2000) { since = now; count = 0; }
    return held = ++count > 6000 || !!(p && p.closest && p.closest('font, [_msttexthash], [_mstmutation]'));
  }
  function text(n) { put(n, 'text', function () { return n.data; }, function (v) { n.data = v; }); }
  function marks(e) { attrs.forEach(function (a) { if (e.hasAttribute(a)) put(e, a, function () { return e.getAttribute(a); }, function (v) { e.setAttribute(a, v); }); }); }
  function all(root) {
    if (held || root.nodeType === 3 && busy(root)) return; if (root.nodeType === 3) return text(root); if (root.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(root.tagName)) return; if (root.closest('.lang')) return;
    marks(root); var w = document.createTreeWalker(root, 5), n; while ((n = w.nextNode())) if (n.nodeType === 3) { if (busy(n)) return; if (!n.parentNode.closest('script, .lang')) text(n); } else marks(n);
  }
  function show() { document.documentElement.lang = on ? 'hi' : 'en'; var b = document.getElementById('langBtn'); if (b) { [['span', 'full', on ? 'English' : 'हिन्दी'], ['span', 'short', on ? 'EN' : 'हि']].forEach(function (x, i) { var e = b.children[i] || b.appendChild(document.createElement(x[0])); e.className = x[1]; e.textContent = x[2]; }); b.lang = on ? 'en' : 'hi'; b.title = on ? 'English' : 'हिन्दी में देखें'; b.setAttribute('aria-label', b.title); } }
  new MutationObserver(function (list) { if (!on || held) return; list.forEach(function (m) { if (m.type === 'childList') m.addedNodes.forEach(all); else if (m.type === 'characterData') { if (!busy(m.target) && (!m.target.parentNode || !m.target.parentNode.closest('.lang'))) text(m.target); } else if (!busy(m.target) && !m.target.closest('.lang')) marks(m.target); }); }).observe(document.documentElement, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: attrs });
  window.tr = function (s) { return on ? find(String(s)) : s; };      // for text that is drawn, not set in the page
  window.tr.page = all;      // for a page that measures its own text
  show(); all(document.body);
  document.addEventListener('DOMContentLoaded', function () {
    show(); if (on) all(document.body); if (on) document.title = find(document.title); var b = document.getElementById('langBtn'); if (!b) return;
    b.onclick = function () { held = false; count = 0; on = !on; try { localStorage.setItem('ddn.lang', JSON.stringify(on ? 'hi' : 'en')); } catch (e) { /* private window */ } show(); all(document.body); document.dispatchEvent(new CustomEvent('lang')); };
  });
})();
