import {createOfflineMap} from './offline-map.js';
import * as L from 'leaflet';
import {PMTiles} from 'pmtiles';
const offlineMaps=new Map();
const MAP_URL='https://bg24-maps-api.bogdankravcenko91.workers.dev/maps/VFR.pmtiles';
export const VFR_SOURCE={id:'cloudflare_vfr',name:'VFR',url:MAP_URL,size:728354977,bounds:[21.9239,43.8792,40.5327,52.8065],minZoom:1,maxZoom:12};
export class AuthenticatedMapSource{
 constructor(getSession,fetcher=globalThis.fetch.bind(globalThis)){this.getSession=getSession;this.fetcher=fetcher;this.offline=null;}
 getKey(){return MAP_URL;}
 async getBytes(offset,length,signal){
  if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<=0||length>16*1024*1024)throw Error('Invalid map byte range');
  const result=await this.getSession();if(result.error)throw result.error;if(!result.data?.session?.access_token)throw Error('Войдите в аккаунт для просмотра VFR');
  if(this.offlineAccountId&&result.data.session.user?.id!==this.offlineAccountId)throw Error('Аккаунт изменился; откройте карту заново');
  if(this.offline){const cached=await this.offline.read(offset,length).catch(()=>null);if(cached){signal?.throwIfAborted();return cached;}}
  return this.getRemoteBytes(offset,length,signal);
 }
 async getRemoteBytes(offset,length,signal){
  if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<=0||length>16*1024*1024)throw Error('Invalid map byte range');
  const result=await this.getSession();if(result.error)throw result.error;const token=result.data?.session?.access_token;if(!token)throw Error('Войдите в аккаунт для просмотра VFR');
  if(this.offlineAccountId&&result.data.session.user?.id!==this.offlineAccountId)throw Error('Аккаунт изменился; откройте карту заново');
  const response=await this.fetcher(MAP_URL,{headers:{Authorization:'Bearer '+token,Range:`bytes=${offset}-${offset+length-1}`},signal,credentials:'omit',cache:'no-store',redirect:'error'});
  if(response.status!==206)throw Error(response.status===401?'VFR: сессия истекла; войдите снова':response.status===403?'VFR: доступ к аккаунту ограничен':'VFR: Worker HTTP '+response.status);
  const data=await response.arrayBuffer();if(data.byteLength>length)throw Error('VFR: invalid range response');const range=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('Content-Range')||'');return {data,etag:response.headers.get('ETag')||undefined,totalSize:range?Number(range[3]):undefined,rangeStart:range?Number(range[1]):undefined};
 }
}
export function createCloudflareVFR(cloud,onError){
 const source=new AuthenticatedMapSource(()=>cloud.client.auth.getSession()),accountId=cloud.profile?.id||globalThis.parent?.BG_ACCOUNT_PROFILE?.id;let offline=null;if(accountId){source.offlineAccountId=accountId;const key=accountId+'|'+MAP_URL;if(!offlineMaps.has(key))offlineMaps.set(key,createOfflineMap({accountId,url:MAP_URL,size:VFR_SOURCE.size,readRemote:(offset,length,signal)=>source.getRemoteBytes(offset,length,signal)}));offline=offlineMaps.get(key);source.offline=offline;}let archive=new PMTiles(source),lastError=0;
 const layer=new (L.GridLayer.extend({
  createTile(coords,done){const image=document.createElement('img');image.alt='';image.setAttribute('role','presentation');const controller=new AbortController();image._bgAbort=controller;
   archive.getZxy(coords.z,coords.x,coords.y,controller.signal).then(tile=>{if(controller.signal.aborted)return;if(!tile){image.style.visibility='hidden';done(null,image);return;}const url=URL.createObjectURL(new Blob([tile.data],{type:'image/jpeg'}));image._bgURL=url;image.onload=()=>done(null,image);image.onerror=()=>done(Error('VFR image decode'),image);image.src=url;}).catch(error=>{if(error.name==='AbortError')return;if(Date.now()-lastError>10000){lastError=Date.now();onError?.(error.message);}done(error,image);});return image;}
 }))({tileSize:256,minZoom:1,maxNativeZoom:12,maxZoom:24,noWrap:true,bounds:L.latLngBounds([43.8792,21.9239],[52.8065,40.5327]),attribution:'VFR · Squadron library',keepBuffer:1});
 layer.on('tileunload',event=>{event.tile._bgAbort?.abort();if(event.tile._bgURL)URL.revokeObjectURL(event.tile._bgURL);});
 if(offline){let version=offline.getState().version;offline.subscribe(state=>{if(state.version!==version){version=state.version;archive=new PMTiles(source);if(layer._map)layer.redraw();}});}
 return {offline,id:'shared:cloudflare_vfr',sourceId:'cloudflare_vfr',name:'VFR',type:'PMTiles · Cloudflare R2',fileSize:VFR_SOURCE.size,remote:true,role:'basemap',group:'maps',opacity:1,color:'#346322',colorEdited:false,defaultVisible:false,layer,bounds:layer.options.bounds};
}
