from pathlib import Path
import xml.etree.ElementTree as E,hashlib,collections,zipfile,json,copy
import argparse
parser=argparse.ArgumentParser(description='Split point obstacles and line powerlines without changing feature data')
parser.add_argument('source',type=Path)
parser.add_argument('output',type=Path)
args=parser.parse_args()
src=args.source;out=args.output;out.mkdir(parents=True,exist_ok=True)
NS='http://www.opengis.net/kml/2.2';GX='http://www.google.com/kml/ext/2.2';E.register_namespace('',NS);E.register_namespace('gx',GX)
def fingerprint(path):
 h=hashlib.sha256()
 with path.open('rb') as f:
  for b in iter(lambda:f.read(1048576),b''):h.update(b)
 return h.hexdigest()
before=fingerprint(src)
def compact(el):
 for node in el.iter():
  if node.text is not None and not node.text.strip():node.text=None
  node.tail=None
 return el
def xml(el):return E.tostring(el,encoding='utf-8').replace((' xmlns="'+NS+'"').encode(),b'').replace((' xmlns:gx="'+GX+'"').encode(),b'')
styles=[]
for event,el in E.iterparse(src,events=('end',)):
 tag=el.tag.rsplit('}',1)[-1]
 if tag in ['Style','StyleMap']:styles.append(copy.deepcopy(compact(el)))
 if tag=='Placemark':el.clear()
paths={'points':out/'Перешкоди.kml','lines':out/'ЛЕП.kml'};handles={k:p.open('wb') for k,p in paths.items()};totals=collections.Counter();segments=collections.Counter();digests={k:hashlib.sha256() for k in paths}
for kind,f in handles.items():
 f.write(('<?xml version="1.0" encoding="UTF-8"?><kml xmlns="'+NS+'" xmlns:gx="'+GX+'"><Document><name>'+('Перешкоди — точкові об’єкти' if kind=='points' else 'ЛЕП — лінійні об’єкти')+'</name>').encode())
 for style in styles:f.write(xml(style))
try:
 for event,el in E.iterparse(src,events=('end',)):
  if el.tag.rsplit('}',1)[-1]!='Placemark':continue
  kinds=collections.Counter(node.tag.rsplit('}',1)[-1] for node in el.iter() if node.tag.rsplit('}',1)[-1] in ['Point','LineString','Polygon','Track'])
  if set(kinds)=={'Point'}:kind='points'
  elif set(kinds)=={'LineString'}:kind='lines'
  else:raise ValueError('Unexpected mixed geometry: '+repr(kinds))
  payload=xml(compact(el));handles[kind].write(payload);digests[kind].update(payload);totals[kind]+=1;segments.update(kinds);el.clear()
finally:
 for f in handles.values():f.write(b'</Document></kml>');f.close()
assert len(styles)>0
style_ids={el.attrib.get('id') for el in styles}
report={'style_ids':sorted(style_ids),'source':str(src),'source_sha256':before,'source_bytes':src.stat().st_size,'placemarks':dict(totals),'geometries':dict(segments),'outputs':{}}
for kind,path in paths.items():
 check=hashlib.sha256();count=0;geometry=collections.Counter()
 for event,el in E.iterparse(path,events=('end',)):
  if el.tag.rsplit('}',1)[-1]=='Placemark':
   for reference in el.findall('.//{*}styleUrl'):
    if reference.text and reference.text.startswith('#'):assert reference.text[1:] in style_ids,reference.text
   check.update(xml(compact(el)));count+=1;geometry.update(node.tag.rsplit('}',1)[-1] for node in el.iter() if node.tag.rsplit('}',1)[-1] in ['Point','LineString']);el.clear()
 assert count==totals[kind] and check.digest()==digests[kind].digest()
 kmz=path.with_suffix('.kmz')
 with zipfile.ZipFile(kmz,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:z.write(path,'doc.kml')
 with zipfile.ZipFile(kmz) as z:assert z.testzip() is None
 report['outputs'][kind]={'kml':str(path),'bytes':path.stat().st_size,'kmz':str(kmz),'kmz_bytes':kmz.stat().st_size,'placemarks':count,'geometries':dict(geometry),'feature_content_sha256':check.hexdigest()}
assert fingerprint(src)==before
(out/'split-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(report,ensure_ascii=True))
