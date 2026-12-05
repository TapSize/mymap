import * as L from 'leaflet';
import {PMTiles} from 'pmtiles';
const MAP_URL='https://bg24-maps-api.bogdankravcenko91.workers.dev/maps/VFR.pmtiles';
export const VFR_SOURCE={id:'cloudflare_vfr',name:'VFR',url:MAP_URL,size:728354977,bounds:[21.9239,43.8792,40.5327,52.8065],minZoom:1,maxZoom:12};
export class AuthenticatedMapSource{
 constructor(getSession,fetcher=globalThis.fetch.bind(globalThis)){this.getSession=getSession;this.fetcher=fetcher;}
 getKey(){return MAP_URL;}
 async getBytes(offset,length,signal){
  if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<=0||length>16*1024*1024)throw Error('Invalid map byte range');
  const result=await this.getSession();if(result.error)throw result.error;const token=result.data?.session?.access_token;if(!token)throw Error('Войдите в аккаунт для просмотра VFR');
  const response=await this.fetcher(MAP_URL,{headers:{Authorization:'Bearer '+token,Range:`bytes=${offset}-${offset+length-1}`},signal,credentials:'omit',cache:'no-store',redirect:'error'});
  if(response.status!==206)throw Error(response.status===401?'VFR: сессия истекла; войдите снова':response.status===403?'VFR: доступ к аккаунту ограничен':'VFR: Worker HTTP '+response.status);
  const data=await response.arrayBuffer();if(data.byteLength>length)throw Error('VFR: invalid range response');return {data,etag:response.headers.get('ETag')||undefined};
 }
}
export function createCloudflareVFR(cloud,onError){
 const archive=new PMTiles(new AuthenticatedMapSource(()=>cloud.client.auth.getSession()));let lastError=0;
 const layer=new (L.GridLayer.extend({
  createTile(coords,done){const image=document.createElement('img');image.alt='';image.setAttribute('role','presentation');const controller=new AbortController();image._bgAbort=controller;
   archive.getZxy(coords.z,coords.x,coords.y,controller.signal).then(tile=>{if(controller.signal.aborted)return;if(!tile){image.style.visibility='hidden';done(null,image);return;}const url=URL.createObjectURL(new Blob([tile.data],{type:'image/jpeg'}));image._bgURL=url;image.onload=()=>done(null,image);image.onerror=()=>done(Error('VFR image decode'),image);image.src=url;}).catch(error=>{if(error.name==='AbortError')return;if(Date.now()-lastError>10000){lastError=Date.now();onError?.(error.message);}done(error,image);});return image;}
 }))({tileSize:256,minZoom:1,maxNativeZoom:12,maxZoom:24,noWrap:true,bounds:L.latLngBounds([43.8792,21.9239],[52.8065,40.5327]),attribution:'VFR · Squadron library',keepBuffer:1});
 layer.on('tileunload',event=>{event.tile._bgAbort?.abort();if(event.tile._bgURL)URL.revokeObjectURL(event.tile._bgURL);});
 return {id:'shared:cloudflare_vfr',sourceId:'cloudflare_vfr',name:'VFR',type:'PMTiles · Cloudflare R2',fileSize:VFR_SOURCE.size,remote:true,role:'basemap',group:'maps',opacity:1,color:'#346322',colorEdited:false,defaultVisible:false,layer,bounds:layer.options.bounds};
}
