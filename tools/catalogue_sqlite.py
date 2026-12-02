import json, sqlite3, argparse
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def build(source, target):
    rows=json.loads(source.read_text())
    with sqlite3.connect(target) as db:
        db.execute("PRAGMA foreign_keys=ON")
        db.executescript("""CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY,name TEXT NOT NULL,category TEXT NOT NULL,material TEXT NOT NULL,brand TEXT,collection TEXT,subcategory TEXT,metadata TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS formats(asset_id TEXT REFERENCES assets(id) ON DELETE CASCADE,format TEXT,path TEXT,PRIMARY KEY(asset_id,format));
        CREATE INDEX IF NOT EXISTS assets_category ON assets(category);
        CREATE INDEX IF NOT EXISTS assets_material ON assets(material);
        CREATE INDEX IF NOT EXISTS assets_brand ON assets(brand);""")
        with db:
            db.execute("DELETE FROM formats")
            db.execute("DELETE FROM assets")
            for a in rows:
                db.execute("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?)",(a['id'],a['name'],a['category'],a['material'],a.get('brand'),a.get('collection'),a.get('subcategory'),json.dumps(a)))
                for k,fmt in [('obj','OBJ'),('rhino','3DM'),('preview','PNG')]:
                    if a.get(k): db.execute("INSERT INTO formats VALUES(?,?,?)",(a['id'],fmt,a[k]))
        assert db.execute("PRAGMA integrity_check").fetchone()[0]=='ok'
        assert db.execute("SELECT COUNT(*) FROM assets").fetchone()[0]==len(rows)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--source',type=Path,default=ROOT/'assets/index.json');p.add_argument('--output',type=Path,default=ROOT/'catalogue.sqlite');a=p.parse_args();build(a.source,a.output)
