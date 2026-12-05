// Cloudflare Worker: private R2 PMTiles via the existing Supabase accounts.
// R2 binding: MAPS. Runtime variable: SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY).
const DEFAULT_SUPABASE_URL='https://xibgxgzejoakiklhnxkg.supabase.co';
const MAX_RANGE=16*1024*1024;
export function parseRange(value,size){
 const match=/^bytes=(\d*)-(\d*)$/.exec(value||'');if(!match||(!match[1]&&!match[2]))return null;
 let start,end;if(!match[1]){const suffix=Number(match[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)return null;start=Math.max(0,size-suffix);end=size-1;}else{start=Number(match[1]);end=match[2]?Number(match[2]):size-1;}
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start)return null;
 end=Math.min(end,size-1);if(end-start+1>MAX_RANGE)return null;return {offset:start,length:end-start+1};
}
export default {async fetch(request,env){
 const origin=request.headers.get('Origin'),allowed=env.ALLOWED_ORIGIN||'https://tapsize.github.io';
 const headers=new Headers({'Vary':'Origin','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
 if(origin===allowed){headers.set('Access-Control-Allow-Origin',allowed);headers.set('Access-Control-Expose-Headers','Content-Length, Content-Range, Accept-Ranges, ETag');}
 const reply=(text,status)=>new Response(text,{status,headers});
 if(origin&&origin!==allowed)return reply('Origin not allowed',403);
 if(request.method==='OPTIONS'){if(origin!==allowed)return reply('Origin not allowed',403);headers.set('Access-Control-Allow-Methods','GET, HEAD, OPTIONS');headers.set('Access-Control-Allow-Headers','Authorization, Range, If-Match, If-None-Match');headers.set('Access-Control-Max-Age','600');return new Response(null,{status:204,headers});}
 if(!['GET','HEAD'].includes(request.method))return reply('Method not allowed',405);
 const url=new URL(request.url);if(url.pathname==='/'||url.pathname==='/health')return reply('BG24 maps gateway ready',200);
 if(!['/maps/VFR.pmtiles','/sources/geojson'].includes(url.pathname))return reply('Not found',404);
 const auth=request.headers.get('Authorization');if(!/^Bearer [^\s]+$/.test(auth||''))return reply('Sign in required',401);
 const key=env.SUPABASE_PUBLISHABLE_KEY||env.SUPABASE_ANON_KEY,base=(env.SUPABASE_URL||DEFAULT_SUPABASE_URL).replace(/\/$/,'');
 if(!env.MAPS||!key||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base))return reply('Worker configuration incomplete',503);
 try{
  const upstreamHeaders={apikey:key,Authorization:auth};
  const userResponse=await fetch(base+'/auth/v1/user',{headers:upstreamHeaders,signal:AbortSignal.timeout(10000)});
  if(!userResponse.ok)return reply(userResponse.status>=500?'Authentication unavailable':'Session expired',userResponse.status>=500?503:401);
  const user=await userResponse.json();if(!/^[0-9a-f-]{36}$/i.test(user.id||''))return reply('Invalid account',401);
  const profileResponse=await fetch(base+'/rest/v1/profiles?select=status,frozen_until,role&id=eq.'+encodeURIComponent(user.id),{headers:upstreamHeaders,signal:AbortSignal.timeout(10000)});
  if(!profileResponse.ok)return reply('Account verification unavailable',503);
  const profiles=await profileResponse.json(),profile=Array.isArray(profiles)?profiles[0]:null;
  if(!profile||!(profile.status==='active'||profile.status==='frozen'&&profile.frozen_until&&Date.parse(profile.frozen_until)<=Date.now()))return reply('Account approval required or access suspended',403);
  if(url.pathname==='/sources/geojson'){
   if(request.method!=='GET')return reply('Method not allowed',405);
   if(profile.role!=='admin')return reply('Administrator required to import external sources',403);
   const id=url.searchParams.get('id');if(!/^[a-zA-Z0-9_-]{10,160}$/.test(id||''))return reply('Invalid Google Drive file ID',400);
   let target='https://drive.usercontent.google.com/download?id='+encodeURIComponent(id)+'&export=download&confirm=t',response;
   for(let redirect=0;redirect<5;redirect++){
    const upstream=new URL(target);if(upstream.protocol!=='https:'||!(['docs.google.com','drive.google.com','drive.usercontent.google.com'].includes(upstream.hostname)||upstream.hostname.endsWith('.googleusercontent.com')))return reply('Source redirect not allowed',403);
    response=await fetch(target,{redirect:'manual',signal:AbortSignal.timeout(20000)});
    if([301,302,303,307,308].includes(response.status)){const next=response.headers.get('Location');if(!next)return reply('Invalid source redirect',502);target=new URL(next,target).href;continue;}break;
   }
   if(!response?.ok)return reply('Google Drive source unavailable; check public sharing',502);
   const limit=8*1024*1024;if(Number(response.headers.get('Content-Length')||0)>limit)return reply('GeoJSON source exceeds 8 MiB',413);
   const reader=response.body.getReader(),chunks=[];let length=0;
   while(true){const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>limit){await reader.cancel();return reply('GeoJSON source exceeds 8 MiB',413);}chunks.push(part.value);}
   const bytes=new Uint8Array(length);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}
   let data;try{data=JSON.parse(new TextDecoder().decode(bytes));}catch{return reply('Google Drive returned HTML or a non-JSON file; check public sharing',422);}
   if(!['FeatureCollection','Feature','GeometryCollection','Point','MultiPoint','LineString','MultiLineString','Polygon','MultiPolygon'].includes(data?.type))return reply('Source is not GeoJSON',422);
   headers.set('Content-Type','application/geo+json; charset=utf-8');return new Response(JSON.stringify(data),{status:200,headers});
  }
  const metadata=await env.MAPS.head('VFR.pmtiles');if(!metadata)return reply('Map not found in R2',404);
  headers.set('Content-Type','application/octet-stream');headers.set('Accept-Ranges','bytes');headers.set('ETag',metadata.httpEtag);
  if(request.method==='HEAD'){headers.set('Content-Length',String(metadata.size));return new Response(null,{status:200,headers});}
  const range=parseRange(request.headers.get('Range'),metadata.size);
  if(!range){headers.set('Content-Range','bytes */'+metadata.size);return reply('A single byte range of at most 16 MiB is required',416);}
  const object=await env.MAPS.get('VFR.pmtiles',{range,onlyIf:{etagMatches:metadata.etag}});
  if(!object)return reply('Map not found',404);if(!('body' in object))return reply('Map changed; retry',412);
  headers.set('Content-Range',`bytes ${range.offset}-${range.offset+range.length-1}/${metadata.size}`);headers.set('Content-Length',String(range.length));
  return new Response(object.body,{status:206,headers});
 }catch{return reply('Map service temporarily unavailable',503);}
}};
