"""Fetch parks, water tanks and roads around Dehradun from Overture Maps (OpenStreetMap data, ODbL).

    python tools/open_data.py <folder>      writes land_use, infrastructure and segment .parquet
"""
import sys, os, pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.compute as pc, pyarrow.parquet as pq
RELEASE, BOX = '2026-12-16.0', (77.93, 30.24, 78.13, 30.43)
s3 = fs.S3FileSystem(anonymous=True, region='us-west-2'); f = lambda k: pc.field('bbox', k)
for theme, kind in (('base', 'land_use'), ('base', 'infrastructure'), ('transportation', 'segment')):
    d = ds.dataset(f'overturemaps-us-west-2/release/{RELEASE}/theme={theme}/type={kind}/', filesystem=s3, format='parquet')
    t = d.to_table(filter=(f('xmin') < BOX[2]) & (f('xmax') > BOX[0]) & (f('ymin') < BOX[3]) & (f('ymax') > BOX[1]))
    pq.write_table(t, os.path.join(sys.argv[1], kind + '.parquet')); print(kind, t.num_rows)
