// The pages must carry the version of the files they load, or browsers can mix old and new files. Fix: python tools/stamp.py
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), crypto = require('crypto'), R = path.join(__dirname, '..');
test('page files carry the current version', () => {
  const h = crypto.createHash('sha256'), files = ['css', 'js', 'layers'].flatMap(d => fs.readdirSync(path.join(R, d), { withFileTypes: true }).filter(e => e.isFile() && !e.name.startsWith('.')).map(e => d + '/' + e.name)).sort();
  for (const f of files) { let b = fs.readFileSync(path.join(R, f)); if (/\.(js|css|json|geojson|csv)$/.test(f)) b = Buffer.from(b.toString('latin1').replace(/\r\n/g, '\n'), 'latin1'); h.update(f + '\0'); h.update(b); h.update('\0'); }
  const v = h.digest('hex').slice(0, 8);
  for (const n of ['index', 'dashboard', 'sources', 'hecras', 'ward']) for (const m of fs.readFileSync(path.join(R, n + '.html'), 'utf8').matchAll(/(?:href|src)="((?:css|js)\/[^"]+)"/g)) assert.ok(m[1].endsWith('?v=' + v), n + '.html: ' + m[1] + ' should end with ?v=' + v);
});
