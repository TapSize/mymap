export const WEATHER_LAYERS=[
{id:'wind',variable:'wind_speed',unit:'m/s',range:[0,25],colors:[[30,90,180],[25,185,190],[120,205,80],[245,195,45],[225,65,105]]},
{id:'gust',variable:'wind_gusts_10m',unit:'m/s',range:[0,35],colors:[[45,100,180],[50,190,175],[240,190,50],[215,50,100]]},
{id:'temp',variable:'temperature_2m',unit:'°C',range:[-25,40],colors:[[100,65,185],[45,155,215],[65,200,155],[245,205,85],[225,65,55]]},
{id:'dew',variable:'dew_point_2m',unit:'°C',range:[-25,25],colors:[[80,65,180],[35,155,200],[70,205,145],[240,185,75]]},
{id:'rain',variable:'precipitation',unit:'mm/h',range:[0,10],zeroTransparent:true,colors:[[65,145,230],[40,200,160],[245,210,50],[225,55,130]]},
{id:'snow',variable:'snowfall',unit:'cm/h',range:[0,3],zeroTransparent:true,colors:[[155,205,250],[85,150,220],[150,90,210]]},
{id:'cloud',variable:'cloud_cover',unit:'%',range:[0,100],zeroTransparent:true,colors:[[110,145,175],[200,215,230],[245,248,255]]},
{id:'lowcloud',variable:'cloud_cover_low',unit:'%',range:[0,100],zeroTransparent:true,colors:[[100,140,175],[190,210,230],[240,245,250]]},
{id:'pressure',variable:'pressure_msl',unit:'hPa',range:[970,1045],colors:[[120,70,180],[45,150,210],[65,200,160],[235,195,65]]},
{id:'humidity',variable:'relative_humidity_2m',unit:'%',range:[0,100],colors:[[200,175,100],[75,190,155],[45,120,210]]},
{id:'visibility',variable:'visibility',unit:'km',range:[0,30000],colors:[[215,70,80],[230,165,70],[100,180,195],[60,125,205]]},
{id:'cape',variable:'cape',unit:'J/kg',range:[0,2500],zeroTransparent:true,colors:[[55,160,190],[160,200,60],[240,165,35],[220,60,125]]}
];
export const windVariable=(name,height)=>name+'_'+height+'m';
export function weatherVariables(height=10){return [...new Set([...WEATHER_LAYERS.map(l=>l.id==='wind'?windVariable('wind_speed',height):l.variable),windVariable('wind_direction',height)])];}
export function windVector(speed,direction){if(!Number.isFinite(speed)||!Number.isFinite(direction))return null;const rad=direction*Math.PI/180;return {u:-speed*Math.sin(rad),v:-speed*Math.cos(rad)};}
export function bilinear(values,x,y){if(values.some(v=>!Number.isFinite(v)))return null;return values[0]*(1-x)*(1-y)+values[1]*x*(1-y)+values[2]*(1-x)*y+values[3]*x*y;}
export function sampleGrid(grid,lat,lng,variable,hour){if(!grid)return null;while(lng<grid.west)lng+=360;while(lng>grid.east&&lng-360>=grid.west)lng-=360;if(lng<grid.west||lng>grid.east||lat<grid.south||lat>grid.north)return null;const x=(lng-grid.west)/(grid.east-grid.west)*(grid.n-1),y=(lat-grid.south)/(grid.north-grid.south)*(grid.n-1),i=Math.min(grid.n-2,Math.floor(x)),j=Math.min(grid.n-2,Math.floor(y));return bilinear([grid.rows[j*grid.n+i],grid.rows[j*grid.n+i+1],grid.rows[(j+1)*grid.n+i],grid.rows[(j+1)*grid.n+i+1]].map(r=>r.hourly?.[variable]?.[hour]),x-i,y-j);}
const windCache=new WeakMap();
export function sampleWind(grid,lat,lng,height,hour){if(!grid)return null;const cacheKey=height+':'+hour;let saved=windCache.get(grid);if(!saved||saved.key!==cacheKey){const converted={...grid,rows:grid.rows.map(r=>{const speed=r.hourly?.[windVariable('wind_speed',height)]?.[hour],direction=r.hourly?.[windVariable('wind_direction',height)]?.[hour],v=windVector(speed,direction);return {hourly:{u:[v?.u??null],v:[v?.v??null]}};})};saved={key:cacheKey,converted};windCache.set(grid,saved);}const u=sampleGrid(saved.converted,lat,lng,'u',0),v=sampleGrid(saved.converted,lat,lng,'v',0);return u===null||v===null?null:{u,v};}
export function colourFor(layer,value){if(!Number.isFinite(value))return null;let t=Math.max(0,Math.min(1,(value-layer.range[0])/(layer.range[1]-layer.range[0])))*(layer.colors.length-1),i=Math.min(layer.colors.length-2,Math.floor(t)),f=t-i;return layer.colors[i].map((v,k)=>Math.round(v*(1-f)+layer.colors[i+1][k]*f));}
export const displayWeather=(layer,value)=>!Number.isFinite(value)?'—':Number((layer.id==='visibility'?value/1000:value).toFixed(layer.id==='cape'?0:1)).toString();

export function particleMotion(wind,dt,factor=1){if(!wind||!Number.isFinite(wind.u)||!Number.isFinite(wind.v))return null;const speed=Math.hypot(wind.u,wind.v);if(speed<.15)return {dx:0,dy:0};const pixelsPerSecond=(18+Math.min(40,speed)*3)*factor,step=pixelsPerSecond*Math.min(.08,Math.max(0,dt));return {dx:wind.u/speed*step,dy:-wind.v/speed*step};}
export function metarCloudSummary(report){const layers=(report.clouds||[]).filter(c=>['FEW','SCT','BKN','OVC'].includes(c.cover)&&Number.isFinite(c.base)&&c.base>=0).sort((a,b)=>a.base-b.base).map(c=>({...c,metres:Math.round(c.base*.3048)}));return {layers,lowest:layers[0]||null,ceiling:layers.find(c=>['BKN','OVC'].includes(c.cover))||null,verticalVisibility:Number.isFinite(report.vertVis)&&report.vertVis>=0?{feet:report.vertVis,metres:Math.round(report.vertVis*.3048)}:null};}
