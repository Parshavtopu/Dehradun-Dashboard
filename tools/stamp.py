"""Give the page files a new version after any change to css/, js/ or layers/.

    python tools/stamp.py

Browsers keep css, js and layer files for a while. Without a version, a page can run a new script with an old style file.
This writes ?v=<version> after each file name in the pages; js/dashboard.js passes the same version on to the files it loads.
`node --test tests/version.test.js` fails when the version is out of date.
"""
import glob, hashlib, os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); h = hashlib.sha256()
text = ('.js', '.css', '.json', '.geojson', '.csv')
for f in sorted(os.path.relpath(p, ROOT).replace(os.sep, '/') for d in ('css', 'js', 'layers') for p in glob.glob(os.path.join(ROOT, d, '*')) if os.path.isfile(p)):
    b = open(os.path.join(ROOT, f), 'rb').read(); h.update(f.encode() + b'\0' + (b.replace(b'\r\n', b'\n') if f.endswith(text) else b) + b'\0')
v = h.hexdigest()[:8]
for n in ('index', 'dashboard', 'sources', 'hecras', 'ward'):
    p = os.path.join(ROOT, n + '.html'); s = open(p, encoding='utf-8', newline='').read()
    open(p, 'w', encoding='utf-8', newline='').write(re.sub(r'((?:href|src)="(?:css|js)/[\w.-]+\.(?:css|js))(?:\?v=\w+)?"', r'\1?v=' + v + '"', s))
print('Version', v)
