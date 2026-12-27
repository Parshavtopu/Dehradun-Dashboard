// Every page runs only this site's own scripts, and nothing private is published by mistake.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), R = path.join(__dirname, '..');
const pages = fs.readdirSync(R).filter(n => n.endsWith('.html')), read = n => fs.readFileSync(path.join(R, n), 'utf8');
function files(d) { return fs.readdirSync(path.join(R, d), { withFileTypes: true }).flatMap(e => e.name === '.git' || e.name === 'node_modules' ? [] : e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]); }
test('every page has the same script rule', () => {
  const rules = pages.map(n => { const m = read(n).match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/); assert.ok(m, n + ' has no Content-Security-Policy line'); return m[1]; });
  assert.strictEqual(new Set(rules).size, 1, 'the rule differs between pages');
  assert.match(rules[0], /script-src 'self' 'wasm-unsafe-eval';/);
});
test('the rule comes before anything that loads', () => {
  for (const n of pages) { const s = read(n), i = s.indexOf('Content-Security-Policy'); assert.ok(i < s.search(/<(script|link|img)\b/), n + ': move the rule above the first link or script'); }
});
test('pages have no outside or inline scripts', () => {
  for (const n of pages) {
    const s = read(n);
    for (const m of s.matchAll(/<script\b([^>]*)>/gi)) assert.match(m[1], /\bsrc="(?!https?:|\/\/)[^"]+"/, n + ': ' + m[0]);
    for (const m of s.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*>/gi)) assert.doesNotMatch(m[0], /href="(https?:)?\/\//, n + ': ' + m[0]);
    assert.doesNotMatch(s, /<[^>]+\son\w+=/i, n + ' has an inline event');
  }
});
test('no access tokens or contact details in the files', () => {
  for (const f of files('.')) {
    if (!/\.(html|js|json|geojson|csv|md|txt|py|ps1|yml)$/.test(f) || /^vendor/.test(f)) continue;
    const s = read(f);
    assert.doesNotMatch(s, /\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_\w{30,}/, f + ' holds a GitHub token');
    if (/\.(geo)?json$/.test(f)) assert.doesNotMatch(s, /"[^"]*(contact|e-?mail|mobile|phone)[^"]*"\s*:/i, f + ' has a contact field');
  }
});
