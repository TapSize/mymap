from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
r=Path(__file__).resolve().parents[1]
target=r.parent/'border-guard-system.zip'
with ZipFile(target,'w',ZIP_DEFLATED,compresslevel=6) as z:
    for p in sorted(r.rglob('*')):
        relative=p.relative_to(r)
        if not p.is_file() or any(part in ('node_modules','dist','library','__pycache__') for part in relative.parts):continue
        if p.suffix in ('.pyc','.zip','.mbtiles','.gpkg'):continue
        z.write(p,'border-guard-system/'+relative.as_posix())
print(target, target.stat().st_size)
