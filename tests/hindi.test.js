// The Hindi list must load, keep every figure of the English text, and leave unknown names alone.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), R = path.join(__dirname, '..');
const w = {}; new Function('window', fs.readFileSync(path.join(R, 'js/hindi.js'), 'utf8'))(w); const H = w.HINDI;
let seen; const page = { documentElement: {}, body: { nodeType: 9 }, getElementById: () => null, addEventListener() {} };
new Function('window', 'document', 'localStorage', 'MutationObserver', fs.readFileSync(path.join(R, 'js/lang.js'), 'utf8'))(w, page, { getItem: () => '"hi"' }, class { constructor(f) { seen = f; } observe() {} });
test('every figure survives translation', () => { const figures = s => (s.match(/\d+(?:[.,]\d+)*/g) || []).sort().join(' '); for (const [en, hi] of Object.entries(H.words)) assert.strictEqual(figures(hi), figures(en), en); });
test('patterns and names', () => {
  assert.strictEqual(w.tr('0.29 km²'), '0.29 वर्ग किमी'); assert.strictEqual(w.tr('Ward 86 Sewala Kala'), 'वार्ड 86 Sewala Kala'); assert.strictEqual(w.tr('8 of 8 events'), '8 में से 8 घटनाएँ');
  assert.strictEqual(w.tr('Chaman Vihar, off GMS Road'), 'Chaman Vihar, off GMS Road'); assert.strictEqual(w.tr('Under 2 m above stream'), 'धारा से 2 मी से कम ऊँचा'); assert.strictEqual(w.tr('7 h 05 min'), '7 घंटे 05 मिनट');
});
test("a browser's page translator cannot keep the page busy without end", () => {
  for (const f of ['index.html', 'dashboard.html', 'ward.html']) { const h = fs.readFileSync(path.join(R, f), 'utf8'); assert.match(h, /<html[^>]* translate="no"/, f); assert.match(h, /<meta name="google" content="notranslate">/, f); }
  const node = { nodeType: 3, data: '', parentNode: { closest: () => null } }; let rounds = 0;
  do { node.data = 'Waterlogging'; seen([{ type: 'characterData', target: node }]); } while (node.data !== 'Waterlogging' && ++rounds < 50000);
  assert.ok(rounds > 1000 && rounds < 10000, 'stopped after ' + rounds);
});
