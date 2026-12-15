import pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.compute as pc, pyarrow as pa, sys, json, shapely
s3=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options='http://127.0.0.1:34239',tls_ca_file_path='/root/.ccr/ca-bundle.crt')
R="overturemaps-us-west-2/release/2026-11-18.0"
X0,X1,Y0,Y1=25.2575,25.2915,54.6830,54.6940
for theme,typ in [("places","place"),("buildings","building"),("buildings","building_part"),("transportation","segment"),("base","land"),("base","water"),("base","land_use"),("base","infrastructure"),("base","land_cover")]:
    try:
        d=ds.dataset(f"{R}/theme={theme}/type={typ}/",filesystem=s3,format='parquet')
        f=(pc.field('bbox','xmin')<X1)&(pc.field('bbox','xmax')>X0)&(pc.field('bbox','ymin')<Y1)&(pc.field('bbox','ymax')>Y0)
        t=d.to_table(filter=f)
        rows=t.to_pylist()
        for r in rows:
            r['wkt']=shapely.from_wkb(r.pop('geometry')).wkt
        json.dump(rows,open(f'raw/{typ}.json','w'),default=str)
        print(typ,len(rows));sys.stdout.flush()
    except Exception as e: print(typ,'ERR',str(e)[:400]);sys.stdout.flush()
