"""Fetch public GeoJSON for the local app; never forwards browser credentials."""
import ipaddress,json,socket
from urllib.parse import urlsplit
from urllib.request import Request,build_opener,HTTPRedirectHandler
from urllib.error import HTTPError,URLError
LIMIT=50*1024*1024
class SourceError(ValueError):pass

def public_url(url):
    if not isinstance(url,str) or len(url)>8192:raise SourceError('Некорректная ссылка источника')
    try:
        parsed=urlsplit(url)
        if parsed.scheme not in ('http','https') or not parsed.hostname or parsed.username or parsed.password or parsed.port not in (None,80,443):raise ValueError()
        addresses=socket.getaddrinfo(parsed.hostname,parsed.port or (443 if parsed.scheme=='https' else 80),type=socket.SOCK_STREAM)
        if not addresses or any(not ipaddress.ip_address(row[4][0]).is_global for row in addresses):raise ValueError()
    except (ValueError,OSError) as error:raise SourceError('Недоступный или недопустимый адрес источника') from error
    return url

class PublicRedirect(HTTPRedirectHandler):
    max_redirections=5
    def redirect_request(self,request,fp,code,message,headers,newurl):
        public_url(newurl)
        return super().redirect_request(request,fp,code,message,headers,newurl)

def fetch_geojson(url):
    public_url(url)
    request=Request(url,headers={'User-Agent':'BG24-MapStudio/1.0','Accept':'application/geo+json, application/json, text/plain, */*','Accept-Encoding':'identity'})
    try:
        with build_opener(PublicRedirect()).open(request,timeout=35) as response:
            if int(response.headers.get('Content-Length','0'))>LIMIT:raise SourceError('Внешний GeoJSON превышает 50 МБ')
            data=response.read(LIMIT+1)
        if len(data)>LIMIT:raise SourceError('Внешний GeoJSON превышает 50 МБ')
        try:value=json.loads(data.decode('utf-8-sig'))
        except (ValueError,UnicodeError) as error:raise SourceError('Источник вернул страницу вместо GeoJSON. Проверьте публичный доступ к файлу.') from error
        if not isinstance(value,dict) or value.get('type') not in ('FeatureCollection','Feature','Point','MultiPoint','LineString','MultiLineString','Polygon','MultiPolygon','GeometryCollection'):raise SourceError('Источник не содержит GeoJSON')
        return value
    except HTTPError as error:raise SourceError('Источник GeoJSON вернул HTTP '+str(error.code)+'. Проверьте доступ по ссылке.') from error
    except (URLError,TimeoutError,OSError) as error:raise SourceError('Не удалось скачать GeoJSON: проверьте сеть и доступность источника.') from error


def fetch_image(url):
    public_url(url)
    try:
        with build_opener(PublicRedirect()).open(Request(url,headers={'User-Agent':'BG24-MapStudio/1.0','Accept':'image/*'}),timeout=30) as response:
            kind=response.headers.get_content_type()
            if kind not in ('image/png','image/jpeg','image/webp','image/gif','image/avif'):raise SourceError('Source is not a raster image')
            data=response.read(20*1024*1024+1)
            if len(data)>20*1024*1024:raise SourceError('Image exceeds 20 MB')
            return data,kind
    except (HTTPError,URLError,TimeoutError,OSError) as error:raise SourceError('Image unavailable: '+str(error)) from error


def fetch_weather_forecast(payload):
    import math
    from urllib.parse import urlencode
    points=payload.get('points',[]);variables=payload.get('variables',[])
    allowed={'temperature_2m','dew_point_2m','precipitation','snowfall','cloud_cover','cloud_cover_low','pressure_msl','relative_humidity_2m','visibility','cape','wind_gusts_10m'}
    allowed.update(f'{name}_{height}m' for name in ('wind_speed','wind_direction') for height in (10,80,120,180))
    if not isinstance(points,list) or not 1<=len(points)<=16 or not isinstance(variables,list) or not variables or any(not isinstance(v,str) or v not in allowed for v in variables):raise SourceError('Invalid weather request')
    for point in points:
        if not isinstance(point,dict) or any(not isinstance(point.get(k),(int,float)) or not math.isfinite(point[k]) or abs(point[k])>limit for k,limit in (('lat',85),('lng',180))):raise SourceError('Invalid weather coordinates')
    query=urlencode({'latitude':','.join(str(p['lat']) for p in points),'longitude':','.join(str(p['lng']) for p in points),'hourly':','.join(variables),'wind_speed_unit':'ms','timeformat':'unixtime','forecast_hours':25,'cell_selection':'nearest'})
    try:
        with build_opener(PublicRedirect()).open(Request('https://api.open-meteo.com/v1/forecast?'+query,headers={'User-Agent':'BG24-MapStudio/1.0','Accept':'application/json'}),timeout=35) as response:
            data=response.read(5*1024*1024+1)
        if len(data)>5*1024*1024:raise SourceError('Weather response exceeds limit')
        return json.loads(data)
    except (HTTPError,URLError,TimeoutError,OSError,ValueError) as error:raise SourceError('Weather unavailable: '+str(error)) from error


_METAR_CACHE={}
def fetch_station_metar(station):
    import re,time
    if not isinstance(station,str) or not re.fullmatch(r'[A-Z0-9]{4}',station):raise SourceError('Invalid ICAO')
    cached=_METAR_CACHE.get(station)
    if cached and time.time()-cached[0]<300:return cached[1]
    url='https://aviationweather.gov/api/data/metar?ids='+station+'&format=json&hours=3'
    try:
        with build_opener(PublicRedirect()).open(Request(url,headers={'User-Agent':'BG24-MapStudio/1.0','Accept':'application/json'}),timeout=25) as response:
            if response.status==204:reports=[]
            else:
                data=response.read(1024*1024+1)
                if len(data)>1024*1024:raise SourceError('METAR response exceeds limit')
                reports=json.loads(data)
        if not isinstance(reports,list):raise SourceError('Invalid METAR response')
        _METAR_CACHE[station]=(time.time(),reports)
        if len(_METAR_CACHE)>32:_METAR_CACHE.pop(next(iter(_METAR_CACHE)))
        return reports
    except (HTTPError,URLError,TimeoutError,OSError,ValueError) as error:raise SourceError('METAR unavailable: '+str(error)) from error
