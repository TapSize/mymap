"""Local-only Map Studio launcher and pre-created file library. Python standard library."""
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs
import json, secrets, os, threading, webbrowser, argparse, hashlib, re, mimetypes
from remote_source import fetch_geojson,fetch_image,fetch_weather_forecast,fetch_station_metar,SourceError
ROOT=Path(__file__).resolve().parent
LIBRARY=ROOT/'library'
TOKEN=secrets.token_urlsafe(32)
FORMATS=['layers/geojson','layers/json','layers/kml','layers/kmz','layers/ms','maps/mbtiles','maps/gpkg','maps/ms','maps/kml','maps/kmz','maps/geojson','maps/json','icons','snapshots/ms','routes','aircraft','markers','StandartIcons']
for folder in FORMATS:(LIBRARY/folder).mkdir(parents=True,exist_ok=True)
import shutil
for icon in (ROOT/'StandartIcons').glob('*'):
    target=LIBRARY/'StandartIcons'/icon.name
    if icon.is_file() and icon.suffix.lower() in ('.png','.jpg','.jpeg','.webp','.gif') and not target.exists():shutil.copy2(icon,target)

def migrate_custom_icons():
    old=LIBRARY/'CustomIcons'
    if not old.is_dir():return
    standard=(LIBRARY/'StandartIcons').resolve();old_root=old.resolve();mapping={}
    if not old_root.is_relative_to(LIBRARY.resolve()) or not standard.is_relative_to(LIBRARY.resolve()):return
    for file in old.rglob('*'):
        if not file.is_file() or not file.resolve().is_relative_to(old_root):continue
        relative=file.relative_to(old);target=standard/relative
        if not target.resolve().is_relative_to(standard):continue
        target.parent.mkdir(parents=True,exist_ok=True)
        if target.exists():target=target.with_name(target.stem+'_'+secrets.token_hex(4)+target.suffix)
        mapping[file.relative_to(LIBRARY).as_posix()]=target.relative_to(LIBRARY.resolve()).as_posix()
        os.replace(file,target)
    manifest=LIBRARY/'project.json'
    if manifest.is_file():
        data=json.loads(manifest.read_text(encoding='utf-8'))
        for icon in data.get('icons',[]):
            if icon.get('path') in mapping:icon['path']=mapping[icon['path']];icon['category']='standard'
        temp=manifest.with_suffix('.migration.tmp');temp.write_text(json.dumps(data,ensure_ascii=False),encoding='utf-8');os.replace(temp,manifest)
    for folder in sorted((p for p in old.rglob('*') if p.is_dir()),key=lambda p:len(p.parts),reverse=True):
        try:folder.rmdir()
        except OSError:pass
    try:old.rmdir()
    except OSError:pass
migrate_custom_icons()

def resolve_file(raw):
    if not raw or '\\' in raw or raw.startswith('/') or any(p in ('','.','..') or ':' in p for p in raw.split('/')):raise ValueError('Invalid path')
    target=(LIBRARY/raw).resolve()
    if not target.is_relative_to(LIBRARY.resolve()):raise ValueError('Outside library')
    if raw!='project.json' and not any(raw.startswith(folder+'/') for folder in FORMATS):raise ValueError('Unsupported library folder')
    return target
class Handler(BaseHTTPRequestHandler):
    def reply(self,status,data,kind='application/json'):
        if isinstance(data,(dict,list)):data=json.dumps(data,ensure_ascii=False).encode()
        if isinstance(data,str):data=data.encode()
        self.send_response(status);self.send_header('Content-Type',kind);self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.end_headers();self.wfile.write(data)
    def permitted(self,write=False):
        expected=f'127.0.0.1:{self.server.server_port}'
        if self.headers.get('Host')!=expected:return False
        origin=self.headers.get('Origin')
        if origin and origin!='http://'+expected:return False
        if write and self.headers.get('X-Map-Library')!=TOKEN:return False
        return True
    def do_GET(self):
        if not self.permitted():return self.reply(403,{'error':'Local access only'})
        parsed=urlparse(self.path)
        if parsed.path in ('/','/index.html'):
            return self.reply(200,(ROOT/'index.html').read_bytes(),'text/html; charset=utf-8')
        if parsed.path.startswith(('/modules/','/StandartIcons/')) or parsed.path in ('/as350-border-guard.glb','/account.js','/account.css','/account-storage.js','/supabase-config.js'):
            from urllib.parse import unquote
            raw=unquote(parsed.path).lstrip('/')
            target=(ROOT/raw).resolve()
            if not target.is_relative_to(ROOT) or not target.is_file():return self.reply(404,{'error':'Not found'})
            if target.name not in ('as350-border-guard.glb','account.js','account.css','account-storage.js','supabase-config.js') and not any(target.is_relative_to(ROOT/folder) for folder in ('modules','StandartIcons')):return self.reply(404,{'error':'Not found'})
            if target.suffix.lower() not in ('.html','.json','.js','.css','.png','.jpg','.jpeg','.webp','.gif','.glb'):return self.reply(404,{'error':'Not found'})
            return self.reply(200,target.read_bytes(),mimetypes.guess_type(target.name)[0] or 'application/octet-stream')
        if parsed.path=='/api/source/image':
            query=parse_qs(parsed.query)
            if query.get('key',[''])[0]!=TOKEN:return self.reply(403,{'error':'Invalid session'})
            try:
                data,kind=fetch_image(query.get('url',[''])[0]);return self.reply(200,data,kind)
            except SourceError as error:return self.reply(400,{'error':str(error)})
        if parsed.path=='/api/library/icons':
            if not self.permitted(True):return self.reply(403,{'error':'Invalid library session'})
            icons=[]
            for category in ('standard',):
                folder='StandartIcons'
                for file in sorted((LIBRARY/folder).rglob('*')):
                    if not file.is_file() or file.suffix.lower() not in ('.png','.jpg','.jpeg','.webp','.gif') or file.stat().st_size>8*1024*1024:continue
                    path=file.relative_to(LIBRARY).as_posix()
                    try:resolve_file(path)
                    except ValueError:continue
                    identifier=file.stem if re.fullmatch(r'(icon_|disk_)[a-zA-Z0-9_-]{1,95}',file.stem) else 'disk_'+hashlib.sha256(path.encode()).hexdigest()[:24]
                    if any(i['id']==identifier for i in icons):identifier='disk_'+hashlib.sha256(path.encode()).hexdigest()[:24]
                    icons.append({'id':identifier,'name':file.name,'path':path,'category':category,'type':mimetypes.guess_type(file.name)[0] or 'image/png'})
                    if len(icons)>=300:break
            return self.reply(200,{'icons':icons[:300]})
        if parsed.path=='/api/library/info':return self.reply(200,{'kind':'bg24-local-library','token':TOKEN,'hasProject':(LIBRARY/'project.json').is_file()})
        if parsed.path=='/api/library/file':
            if not self.permitted(True):return self.reply(403,{'error':'Invalid library session'})
            try:target=resolve_file(parse_qs(parsed.query).get('path',[''])[0])
            except ValueError as e:return self.reply(400,{'error':str(e)})
            if not target.is_file():return self.reply(404,{'error':'File not found'})
            return self.reply(200,target.read_bytes(),'application/octet-stream')
        return self.reply(404,{'error':'Not found'})
    def do_POST(self):
        if not self.permitted(True):return self.reply(403,{'error':'Invalid library session'})
        if urlparse(self.path).path not in ('/api/source/geojson','/api/weather/forecast','/api/weather/metar'):return self.reply(404,{'error':'Not found'})
        try:
            size=int(self.headers.get('Content-Length','0'))
            if size<=0 or size>16384:raise ValueError('Invalid source request')
            request=json.loads(self.rfile.read(size))
            if not isinstance(request,dict):raise ValueError('Invalid source request')
            result=fetch_station_metar(request.get('station')) if urlparse(self.path).path=='/api/weather/metar' else fetch_weather_forecast(request) if urlparse(self.path).path=='/api/weather/forecast' else fetch_geojson(request.get('url'))
            return self.reply(200,result)
        except (ValueError,SourceError) as error:return self.reply(400,{'error':str(error)})
    def do_PUT(self):
        if not self.permitted(True):return self.reply(403,{'error':'Invalid library session'})
        parsed=urlparse(self.path)
        if parsed.path!='/api/library/file':return self.reply(404,{'error':'Not found'})
        try:
            target=resolve_file(parse_qs(parsed.query).get('path',[''])[0]);size=int(self.headers.get('Content-Length','0'))
            if size<0 or size>800*1024*1024:raise ValueError('File exceeds 800 MB')
            if target.name=='project.json' and size>8*1024*1024:raise ValueError('Manifest exceeds 8 MB')
            target.parent.mkdir(parents=True,exist_ok=True)
            temp=target.with_name(target.name+'.'+secrets.token_hex(5)+'.tmp')
            try:
                with temp.open('wb') as stream:
                    remaining=size
                    while remaining:
                        chunk=self.rfile.read(min(1024*1024,remaining))
                        if not chunk:raise ValueError('Incomplete upload')
                        stream.write(chunk);remaining-=len(chunk)
                os.replace(temp,target)
            finally:
                if temp.exists():temp.unlink()
            self.reply(200,{'saved':True})
        except (ValueError,OSError) as e:self.reply(400,{'error':str(e)})
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--port',type=int,default=8769);parser.add_argument('--no-browser',action='store_true');args=parser.parse_args()
    server=None
    for candidate in range(args.port,args.port+20):
        try:server=ThreadingHTTPServer(('127.0.0.1',candidate),Handler);break
        except OSError:continue
    if server is None:raise SystemExit('No available local port. Close an existing Map Studio window and try again.')
    url=f'http://127.0.0.1:{server.server_port}/'
    print('BORDER GUARD 24 SQUADRON · FLIGHT PREPARATION SYSTEM\n'+url+'\nLibrary: '+str(LIBRARY)+'\nKeep this window open. Ctrl+C to stop.',flush=True)
    if not args.no_browser:threading.Timer(.7,lambda:webbrowser.open(url)).start()
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()
