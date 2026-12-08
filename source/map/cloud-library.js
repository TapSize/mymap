import {offlineMapControls} from './offline-map-ui.js';
import {createCloudflareVFR} from './cloudflare-vfr.js';
import {createLibraryRefresh} from './library-refresh.js';
import {readLibraryZIP} from './library-archive.js';
import JSZip from 'jszip';
import * as L from 'leaflet';
import {databaseEntries,validateManifest} from './project-database.js';
import {applyAppearance,decodeIcon,appearancePanel,featureEditor} from './appearance.js';
import {uiIcon,iconButton,uploadCard} from './ui-design.js';
import {normalizePlanner} from './route-math.js';

const words={
 shared:['Общая библиотека','Спільна бібліотека','Shared library','Bibliothèque commune'],personal:['Мои маршруты','Мої маршрути','My routes','Mes routes'],
 sharedHelp:['Материалы эскадрильи · видимость только для вас','Матеріали ескадрильї · видимість лише для вас','Squadron resources · your visibility settings','Ressources de l’escadrille · votre affichage'],personalHelp:['Личные планы полётов · сохранение в аккаунте','Особисті плани польотів · збереження в акаунті','Personal flight plans · saved to your account','Plans de vol personnels · enregistrés sur votre compte'],
 globalEdit:['Общие изменения видны всем пользователям','Спільні зміни бачать усі користувачі','Shared edits apply to all users','Modifications communes pour tous'],edit:['Редактировать','Редагувати','Edit library','Modifier'],editing:['Редактирование','Редагування','Editing','Modification'],open:['Открыть для редактирования','Відкрити для редагування','Open editor','Ouvrir l’éditeur'],
 upload:['Загрузить библиотеку','Завантажити бібліотеку','Import library','Importer la bibliothèque'],export:['Экспортировать библиотеку','Експортувати бібліотеку','Export library','Exporter la bibliothèque'],clear:['Очистить библиотеку','Очистити бібліотеку','Clear library','Vider la bibliothèque'],save:['Сохранить','Зберегти','Save','Enregistrer'],
 loading:['Загрузка…','Завантаження…','Loading…','Chargement…'],saved:['Сохранено в аккаунте','Збережено в акаунті','Saved to account','Enregistré sur le compte'],empty:['В этом разделе пока нет объектов','У цьому розділі поки немає об’єктів','No items in this category','Aucun objet dans cette catégorie'],
 maps:['Карты','Карти','Maps','Cartes'],layers:['Слои','Шари','Layers','Couches'],markers:['Метки','Мітки','Markers','Repères'],routes:['Маршруты','Маршрути','Routes','Routes'],
 adminOnly:['Редактирование доступно только администратору','Редагування доступне лише адміністратору','Only administrators can edit this library','Modification réservée aux administrateurs'],
 clearConfirm:['Очистить эту библиотеку? Это изменение сохранится в аккаунте.','Очистити цю бібліотеку? Зміну буде збережено в акаунті.','Clear this library? This change will be saved to the account.','Vider cette bibliothèque ? La modification sera enregistrée sur le compte.'],
 importConfirm:['Заменить эту библиотеку содержимым ZIP?','Замінити цю бібліотеку вмістом ZIP?','Replace this library with the ZIP contents?','Remplacer cette bibliothèque par le contenu du ZIP ?'],readOnly:['Только просмотр','Лише перегляд','Read only','Lecture seule']
};
const formatBytes=n=>!Number.isFinite(n)?'—':n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(2)+' MB';
const create=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const iconFor=group=>({maps:'map',layers:'layers',markers:'markers',routes:'routes'}[group]);


export function createCloudLibrary({map,getSnapshot,hydrate,clearActive,language,translate,importShared,notice,baseOff,baseSync,iconAssets,refreshIcons,importRoutes,exportRoutes}){
 const cloud=parent.BGCloud,profile=parent.BG_ACCOUNT_PROFILE;if(!cloud||!profile)throw Error('Account required');
 const editor=new URLSearchParams(location.search).get('scope')==='shared',editable=profile.role==='admin';
 if(editor&&!editable)throw Error('Shared library: administrator only');
 const scope=editor?'shared':profile.id,other=editor?profile.id:'shared',t=k=>words[k]?.[['ru','uk','en','fr'].indexOf(language())]||k;
 const host=document.getElementById('libraryWorkspace'),database=document.getElementById('databasePanel');
 const cards=new Map();let ready=false,timer,running=false,again=false,conflict=false,secondary=[],secondaryPayload=null,visible={},actionBusy=false,secondaryTimer,secondarySaving=false,secondaryDirty=false,secondaryConflict=false,secondaryRevision=0;let secondaryAssets=new Map();
 const mergeIcons=()=>{for(const [id,a]of iconAssets||[])secondaryAssets.set(id,a);};
 const canEditSecondary=kind=>kind==='shared'&&editable;
 const original=[...host.children],builtInBasemaps=!editor?document.querySelector('.basemaps'):null;const groupNames={shared:['maps','layers','markers'],personal:['routes']};
 const zipInput=create('input');zipInput.type='file';zipInput.accept='.zip';zipInput.hidden=true;host.append(zipInput);let importingScope='shared';

 function makeCard(kind){
  const active=(kind==='shared')===editor,section=create('section',undefined,'library-base-card '+kind+(active?' is-editing':'')),head=create('div',undefined,'base-card-heading'),badge=create('div',undefined,'base-card-symbol');badge.append(uiIcon(kind==='shared'?'layers':'user'));
  const copy=create('div'),title=create('h2'),description=create('p'),tag=create('span',undefined,'base-card-tag');copy.append(title,description);head.append(badge,copy,tag);
  const actions=create('div',undefined,'base-card-transfers'),status=create('div',undefined,'base-card-status'),content=create('div',undefined,'base-card-content'),footer=create('div',undefined,'base-card-footer');
  section.append(head,actions,status,content,footer);const buttons={};
  for(const [key,icon]of [['upload','upload'],['export','download'],['clear','trash']]){const b=create('button');b.type='button';iconButton(b,icon,'');b.classList.add('base-transfer',key);actions.append(b);buttons[key]=b;}
  const edit=create('button');edit.type='button';edit.className='base-edit-button';const save=create('button');save.type='button';save.className='base-save-button';footer.append(edit,save);
  const card={kind,active,section,title,description,tag,status,content,buttons,edit,save};cards.set(kind,card);return card;
 }
 const sharedCard=makeCard('shared'),personalCard=makeCard('personal');host.prepend(sharedCard.section,personalCard.section);
 const active=editor?sharedCard:personalCard,inactive=editor?personalCard:sharedCard;
 const cacheSubscriptions=[];
 const refreshLibrary=createLibraryRefresh(()=>{renderSecondary();permissions();});
 map.on('layeradd layerremove',event=>{if(secondary.some(record=>record.layer===event.layer))refreshLibrary();});
 database.hidden=true;active.content.append(database);
 // Reuse the complete existing editor: the same controls, file importers and appearance editors.
 for(const group of groupNames[active.kind])active.content.append(document.getElementById(group+'Section'));
 for(const node of original){if(node===database||node.classList.contains('library-section'))continue;if(node.classList.contains('remember')||!editor)node.hidden=true;else active.content.append(node);}
 for(const id of ['markersSection','layersSection'])document.getElementById(id).hidden=!editor;document.getElementById('mapsSection').hidden=!editor;document.getElementById('routesSection').hidden=editor;
 for(const button of document.querySelectorAll('[data-workspace="planning"]'))button.hidden=editor;
 document.getElementById('ownMarkerButton').hidden=true;

 function updateText(){
  for(const card of cards.values()){
   card.title.textContent=t(card.kind);card.description.textContent=t(card.kind==='shared'?(card.active?'globalEdit':'sharedHelp'):'personalHelp');card.tag.textContent=t(card.active||canEditSecondary(card.kind)?'editing':'readOnly');
   for(const key of ['upload','export','clear']){iconButton(card.buttons[key],key==='export'?'download':key==='clear'?'trash':'upload',t(key));card.buttons[key].title=t(key);card.buttons[key].ariaLabel=t(card.kind)+' · '+t(key);}
   card.edit.hidden=true;iconButton(card.edit,'edit',t('open'));
   card.save.hidden=!card.active&&!canEditSecondary(card.kind);iconButton(card.save,'save',t('save'));
  }renderSecondary();permissions();
 }
 function permissions(){inactive.content.inert=secondarySaving||actionBusy;for(const button of inactive.content.querySelectorAll('.asset-transfer button'))button.disabled=button.dataset.mapUploadPaused==='true'||secondarySaving||actionBusy||!ready||secondaryConflict;for(const card of cards.values()){const canWrite=card.kind!=='shared'||editable;card.buttons.upload.disabled=card.buttons.clear.disabled=!canWrite||!ready||actionBusy||running||secondarySaving;card.buttons.export.disabled=!ready||actionBusy||running||secondarySaving;card.save.disabled=!ready||conflict||running||actionBusy||secondarySaving||secondaryConflict;card.edit.disabled=!ready||actionBusy||running||secondarySaving;if(!canWrite){card.buttons.upload.title=card.buttons.clear.title=t('adminOnly');}}}
 const secondaryID=kind=>kind==='shared'?'shared':'personal';
 function sync(record){
  const show=visible[record.id]??record.defaultVisible;
  if(show){if(record.group==='maps'){for(const other of secondary.filter(r=>r.group==='maps'&&r!==record)){visible[other.id]=false;if(map.hasLayer(other.layer))map.removeLayer(other.layer);}baseOff(record.name);}if(!map.hasLayer(record.layer))record.layer.addTo(map);}
  else if(map.hasLayer(record.layer))map.removeLayer(record.layer);
 }
 function visibilityChanged(){baseSync?.();if(editor)BGStorage.setItem('bg24-shared-editor-visibility',JSON.stringify(visible));else schedule();renderSecondary();}
 function renderSecondary(){
  for(const unsubscribe of cacheSubscriptions.splice(0))unsubscribe();
  const scroll=document.querySelector('.sidebar')?.scrollTop||0;
  inactive.content.replaceChildren();
  for(const group of groupNames[inactive.kind]){
   const rows=secondary.filter(r=>r.group===group),details=create('details',undefined,'library-section secondary-category'),summary=create('summary'),toggle=create('input'),symbol=create('i',undefined,'section-symbol');details.dataset.group=group;details.open=BGStorage.getItem('bg24-map-open-'+inactive.kind+'-'+group)==='true';
   symbol.append(uiIcon(iconFor(group)));toggle.type='checkbox';toggle.checked=rows.some(r=>visible[r.id]??r.defaultVisible);toggle.disabled=!rows.length;toggle.ariaLabel=t(inactive.kind)+' · '+t(group);summary.append(toggle,symbol,create('span',t(group)),create('b',String(rows.length+(group==='maps'?3:0)).padStart(2,'0')));details.append(summary);
   toggle.onclick=e=>e.stopPropagation();toggle.onchange=()=>{for(const r of rows){visible[r.id]=toggle.checked;sync(r);}visibilityChanged();};
   details.ontoggle=()=>BGStorage.setItem('bg24-map-open-'+inactive.kind+'-'+group,String(details.open));
   const body=create('div',undefined,'secondary-category-body');if(group==='maps'&&builtInBasemaps)body.append(builtInBasemaps);if(canEditSecondary(inactive.kind))body.append(categoryUpload(group));if(!rows.length&&group!=='maps')body.append(create('div',t('empty'),'base-empty'));
   for(const r of rows){const card=create('section',undefined,'layer readonly-layer'+((visible[r.id]??r.defaultVisible)?'':' off'));card.style.setProperty('--layer-color',r.color||'#609eea');const head=create('div',undefined,'layer-head'),check=create('input'),name=create('span',r.name,'layer-name'),fit=create('button');check.type='checkbox';check.checked=visible[r.id]??r.defaultVisible;check.ariaLabel=t(inactive.kind)+' · '+r.name;check.onchange=()=>{visible[r.id]=check.checked;sync(r);visibilityChanged();};fit.type='button';fit.append(uiIcon('locate'));fit.title=r.name;fit.ariaLabel=r.name+' · ⌖';fit.onclick=()=>{const bounds=r.layer.getBounds?.()||r.bounds;if(bounds?.isValid?.())map.fitBounds(bounds,{padding:[35,35],maxZoom:16});};head.append(check,name,fit);let cacheControls;if(r.offline){head.classList.add('has-offline-map');cacheControls=offlineMapControls({offline:r.offline,name:r.name,language,notice});head.append(cacheControls.button);cacheSubscriptions.push(cacheControls.unsubscribe);}card.append(head,create('div',(r.type||t(group))+' · '+formatBytes(r.fileSize),'layer-type'));if(cacheControls)card.append(cacheControls.panel);body.append(card);if(canEditSecondary(inactive.kind)){try{enhanceRow(card,r);}catch(error){card.append(create('small',error.message,'layer-notice'));console.error('Layer editor:',r.name,error);}}}
   details.append(body);inactive.content.append(details);
  }
  const sidebar=document.querySelector('.sidebar');if(sidebar)sidebar.scrollTop=scroll;
 }
 function categoryUpload(group){
  const input=create('input');input.type='file';input.multiple=true;input.hidden=true;input.accept='.ms,.kml,.kmz,.geojson,.json,.mbtiles,.gpkg';
  const button=create('button');iconButton(button,'upload',translate(group==='maps'?'addBasemap':group==='markers'?'addMarkers':'addFiles'));button.disabled=group==='maps'||actionBusy||secondarySaving;if(group==='maps'){button.dataset.mapUploadPaused='true';button.title=button.ariaLabel=['Загрузка карт временно отключена','Завантаження карт тимчасово вимкнено','Map uploads temporarily disabled','Import de cartes temporairement désactivé'][['ru','uk','en','fr'].indexOf(language())];}
  const card=uploadCard({button,formats:group==='maps'?'MBTiles · GPKG · MS · KML · KMZ':'MS · KML · KMZ · GeoJSON · MBTiles · GPKG',tr:translate,onClick:()=>input.click(),onFiles:files=>{if(group!=='maps')addFiles(files,group);}});
  input.onchange=()=>{const files=[...input.files];input.value='';addFiles(files,group);};card.append(input);return card;
 }
 function applySecondary(record){mergeIcons();
  if(record.layer.setOpacity)record.layer.setOpacity(record.opacity);applyAppearance(record,secondaryAssets);
  if(!record.layer.setAppearance&&record.layer.setStyle)record.layer.setStyle({color:record.color,opacity:record.opacity});
 }
 function attachFeatureEditor(record){if(!canEditSecondary(inactive.kind)||!record.layer.source)return;record.layer.source._bgFeatureEditor=(content,feature,key)=>{const panel=featureEditor(record,key,feature,{tr:translate,onChange:()=>{applySecondary(record);queueSecondary();}});content.querySelector('strong')?.after(panel);};}
 function enhanceRow(card,r){
  const original=card.querySelector('.layer-name'),name=create('input',undefined,'layer-name');name.value=r.name;name.maxLength=150;name.ariaLabel=translate('name');name.onchange=()=>{r.name=name.value.trim()||r.name;queueSecondary();};original.replaceWith(name);
  const tools=create('div',undefined,'layer-tools'),color=create('input'),opacity=create('input'),output=create('span',Math.round(r.opacity*100)+'%','opacity-value'),remove=create('button');
  color.type='color';color.value=r.color;color.ariaLabel=translate('color');color.oninput=()=>{r.color=color.value;r.colorEdited=true;card.style.setProperty('--layer-color',r.color);applySecondary(r);queueSecondary();};
  opacity.type='range';opacity.className='opacity';opacity.min=0;opacity.max=100;opacity.value=r.opacity*100;opacity.ariaLabel=translate('opacity')+' · '+r.name;opacity.oninput=()=>{r.opacity=Number(opacity.value)/100;output.textContent=opacity.value+'%';applySecondary(r);queueSecondary();};
  remove.type='button';remove.append(uiIcon('trash'));remove.ariaLabel=translate('remove')+' · '+r.name;remove.title=translate('remove');remove.disabled=secondarySaving;remove.onclick=()=>{if(map.hasLayer(r.layer))map.removeLayer(r.layer);secondary=secondary.filter(other=>other!==r);baseSync?.();queueSecondary();renderSecondary();};
  tools.append(color,opacity,output,remove);card.append(tools,appearancePanel(r,{tr:translate,assets:secondaryAssets,onRefresh:async()=>{await refreshIcons?.();mergeIcons();},onChange:()=>{applySecondary(r);queueSecondary();}}));
 }
 function queueSecondary(){if(!ready||!canEditSecondary(inactive.kind)||secondaryConflict)return;secondaryDirty=true;secondaryRevision++;clearTimeout(secondaryTimer);secondaryTimer=setTimeout(flushSecondary,1800);}
 async function flushSecondary(){
  if(!secondaryDirty)return true;if(secondarySaving||secondaryConflict||!ready)return false;
  secondarySaving=true;const savedRevision=secondaryRevision;let succeeded=false;clearTimeout(secondaryTimer);permissions();inactive.status.textContent='↑ '+t('save');
  try{
   const payload=secondaryPayload||{manifest:{format:'bg24-map-database',version:1,settings:{rows:{}},files:[],icons:[]},files:[],icons:[]},manifest=structuredClone(payload.manifest),entries=new Map();manifest.settings.rows={};manifest.settings.cloudflareVFR=secondary.some(record=>record.remote);manifest.files=[];manifest.settings.routes=[];manifest.settings.aircraftFleet=[];manifest.settings.myMarker=null;delete manifest.settings.secondaryVisibility;delete manifest.settings.sharedVisibility;
   for(const file of payload.files){const owned=secondary.filter(r=>r.fileId===file.id);if(!owned.length)continue;if(/\.ms$/i.test(file.name)&&owned.every((r,i)=>r.sourceKey==='ms:'+i&&r.layer.originalData)){const escape=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;');const xml='<?xml version="1.0" encoding="UTF-8"?><mapSources>'+owned.map(r=>'<customMapSource><name>'+escape(r.name)+'</name><geojson><![CDATA['+JSON.stringify(r.layer.originalData).replace(/\]\]>/g,']]]]><![CDATA[>')+']]></geojson></customMapSource>').join('')+'</mapSources>';file.restorePath='snapshots/ms/'+file.id+'.ms';file.restoreFile=new File([xml],file.id+'.ms',{type:'application/xml'});}const entry={...file};delete entry.file;delete entry.restoreFile;entry.keys=owned.map(r=>r.sourceKey);manifest.files.push(entry);entries.set(entry.path,file.file);if(entry.restorePath&&file.restoreFile)entries.set(entry.restorePath,file.restoreFile);}
   secondary.forEach((r,i)=>{manifest.settings.rows[r.sourceId]={name:r.name,role:r.role||'overlay',visible:r.defaultVisible,opacity:r.opacity,color:r.color,colorEdited:r.colorEdited,appearance:r.appearance,featureOverrides:r.featureOverrides,order:i};});
   for(const icon of payload.icons)entries.set(icon.path,icon.file);
   await cloud.saveLibrary(other,manifest,entries,(sent,total)=>inactive.status.textContent='↑ '+Math.round(sent/total*100)+'%');secondaryPayload={...payload,manifest,files:payload.files.filter(f=>manifest.files.some(e=>e.id===f.id))};succeeded=true;secondaryDirty=secondaryRevision!==savedRevision;inactive.status.textContent=t('saved')+' · '+new Date().toLocaleTimeString();return true;
  }catch(error){secondaryConflict=error.message?.includes('CONFLICT');inactive.status.textContent=error.message;notice(error.message,'bad',18000);return false;}
  finally{secondarySaving=false;permissions();if(secondaryDirty&&succeeded&&!secondaryConflict)secondaryTimer=setTimeout(flushSecondary,1800);}
 }
 async function addFiles(files,group){
  if(group==='maps'){notice('Загрузка карт временно отключена · Cloudflare R2','warn');return;}
  if(!canEditSecondary(inactive.kind)||actionBusy||secondarySaving||secondaryConflict||!ready)return;
  actionBusy=true;permissions();const failures=[];
  try{
   secondaryPayload||={manifest:{format:'bg24-map-database',version:1,settings:{rows:{}},files:[],icons:[]},files:[],icons:[]};
   for(const file of [...files]){try{
    if(/\.mbtiles$/i.test(file.name))throw Error('Загрузка карт временно отключена');if(file.size>50*1024*1024)throw Error(file.name+' — MAX 50 MB / Supabase Storage');if(file.size>(matchMedia('(max-width:650px)').matches?300:800)*1024*1024)throw Error('File exceeds browser size limit');
    const id='shared_'+crypto.randomUUID().replace(/-/g,''),entry={id,name:file.name,path:(group==='maps'?'maps':group==='markers'?'markers':'layers')+'/'+file.name.split('.').at(-1).toLowerCase()+'/'+id+'_'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_'),file},results=await importShared(entry);if(results.items.some(item=>/GPKG.*tiles|MBTiles/i.test(item.type||'')))throw Error('Загрузка карт временно отключена');entry.keys=[];
    for(const item of results.items){const key=id+'::'+item.key,record={...item,id:'shared:'+key,sourceId:key,fileId:id,fileSize:file.size,sourceKey:item.key,role:group==='maps'?'basemap':'overlay',color:'#347ac4',colorEdited:false,opacity:1,defaultVisible:group!=='maps'};record.group=record.role==='basemap'?'maps':record.layer.originalData?.features?.every(f=>['Point','MultiPoint'].includes(f.geometry?.type))?'markers':'layers';attachFeatureEditor(record);applySecondary(record);secondary.push(record);entry.keys.push(item.key);sync(record);refreshLibrary();}
    if(entry.keys.length)secondaryPayload.files.push(entry);else throw Error('No supported layers');
   }catch(error){failures.push(file.name+': '+error.message);}}
   renderSecondary();if(secondaryPayload.files.length){secondaryDirty=true;secondaryRevision++;await flushSecondary();}renderSecondary();if(failures.length)notice(failures.join('\n'),'bad',18000);
  }finally{actionBusy=false;permissions();refreshLibrary();}
 }
 async function removeSecondary(){for(const r of secondary)if(map.hasLayer(r.layer))map.removeLayer(r.layer);secondary=[];secondaryPayload=null;}
 async function loadSecondary(){
  await removeSecondary();let manifest=await cloud.loadLibrary(other);if(inactive.kind==='shared'&&!manifest?.files)manifest={format:'bg24-map-database',version:1,settings:{rows:{}},files:[],icons:[]};if(!manifest?.files){renderSecondary();return;}validateManifest(manifest);const payload=await cloud.libraryPayload(manifest);secondaryPayload=payload;const assets=new Map();secondaryAssets=assets;
  for(const icon of payload.icons)assets.set(icon.id,{name:icon.name,dataURL:await decodeIcon(new File([icon.file],icon.name)),file:icon.file});
  for(const file of payload.files){const results=await importShared(file);for(const item of results.items){const key=file.id+'::'+item.key,row=manifest.settings.rows?.[key]||{},record={...item,...row,sourceId:key,fileId:file.id,fileSize:file.file.size,sourceKey:item.key,id:secondaryID(inactive.kind)+':'+key,appearance:row.appearance,featureOverrides:row.featureOverrides};
   record.opacity=Number.isFinite(row.opacity)?Math.max(0,Math.min(1,row.opacity)):1;record.color=/^#[0-9a-f]{6}$/i.test(row.color)?row.color:'#347ac4';record.colorEdited=row.colorEdited===true;record.group=record.role==='basemap'?'maps':record.layer.originalData?.features?.every(f=>['Point','MultiPoint'].includes(f.geometry?.type))?'markers':'layers';record.defaultVisible=record.group==='maps'?false:row.visible!==false;
   applyAppearance(record,assets);if(record.layer.setOpacity)record.layer.setOpacity(record.opacity??1);else record.layer.setStyle?.({opacity:record.opacity??1,color:record.color});attachFeatureEditor(record);secondary.push(record);
  }}
  if(inactive.kind==='shared'&&manifest.settings.cloudflareVFR!==false){const remote=createCloudflareVFR(cloud,message=>notice(message,'bad',10000));const row=manifest.settings.rows?.[remote.sourceId]||{};remote.name=row.name||remote.name;remote.opacity=Number.isFinite(row.opacity)?row.opacity:1;remote.layer.setOpacity(remote.opacity);secondary.push(remote);}
  if(editor){for(const route of normalizePlanner(manifest.settings).routes){const points=route.points.map(p=>[p.lat,p.lng]);if(!points.length)continue;const layer=L.featureGroup();L.polyline(points,{color:route.color||'#62a3e8',weight:3}).addTo(layer);for(const ll of points)L.circleMarker(ll,{radius:5,color:'#172a3c',fillColor:'#fff',fillOpacity:1,weight:2}).addTo(layer);secondary.push({id:'personal-route:'+route.id,name:route.name,type:'ROUTE',group:'routes',color:route.color,layer,defaultVisible:route.visible!==false});}}
  for(const r of secondary)sync(r);baseSync?.();renderSecondary();refreshLibrary();
 }
 async function start(){
  for(const c of cards.values())c.status.textContent=t('loading');permissions();
  try{const manifest=await cloud.loadLibrary(scope);if(manifest?.files){validateManifest(manifest);visible=!editor?(manifest.settings.secondaryVisibility||Object.fromEntries(Object.entries(manifest.settings.sharedVisibility||{}).map(([k,v])=>['shared:'+k,v]))):JSON.parse(BGStorage.getItem('bg24-shared-editor-visibility')||'{}');const personal=structuredClone(manifest);if(!editor){personal.files=[];personal.icons=[];personal.cloudFiles={};personal.settings.rows={};personal.settings.myMarker=null;}await hydrate(await cloud.libraryPayload(personal));}await loadSecondary();ready=true;refreshLibrary();for(const c of cards.values())c.status.textContent=t('saved');updateText();}
  catch(error){active.status.textContent=error.message;notice(error.message,'bad',18000);throw error;}
 }
 async function flush(){
  if(!ready||conflict)return false;if(running){again=true;return false;}clearTimeout(timer);running=true;permissions();active.status.textContent='↑ '+t('save');
  try{const snapshot=await getSnapshot();if(!editor){snapshot.settings.secondaryVisibility=visible;snapshot.settings.rows={};snapshot.settings.myMarker=null;snapshot.owners=[];snapshot.assets=new Map();snapshot.extraFiles=[];}else{delete snapshot.settings.secondaryVisibility;delete snapshot.settings.sharedVisibility;BGStorage.setItem('bg24-shared-editor-visibility',JSON.stringify(visible));snapshot.settings.routes=[];snapshot.settings.aircraftFleet=[];snapshot.settings.myMarker=null;}const {manifest,entries}=await databaseEntries(snapshot);await cloud.saveLibrary(scope,manifest,entries,(sent,total)=>active.status.textContent='↑ '+Math.round(sent/total*100)+'%');active.status.textContent=t('saved')+' · '+new Date().toLocaleTimeString();return true;}
  catch(error){conflict=error.message?.includes('CONFLICT');active.status.textContent=error.message;notice(error.message,'bad',15000);return false;}
  finally{running=false;permissions();if(again){again=false;schedule();}}
 }
 function schedule(){if(!ready||conflict)return;clearTimeout(timer);timer=setTimeout(flush,2500);}
 async function mutateSecondary(manifest,entries){
  if(manifest.files?.some(file=>file.path?.startsWith('maps/')||/\.mbtiles$/i.test(file.name)||file.keys?.some(key=>manifest.settings?.rows?.[file.id+'::'+key]?.role==='basemap')))throw Error('Загрузка карт временно отключена; слои и метки доступны');
  if(inactive.kind==='shared'&&!editable)throw Error(t('adminOnly'));
  if(inactive.kind==='shared'){manifest=structuredClone(manifest);manifest.settings.routes=[];manifest.settings.aircraftFleet=[];manifest.settings.myMarker=null;}
  await cloud.saveLibrary(other,manifest,entries,(sent,total)=>inactive.status.textContent='↑ '+Math.round(sent/total*100)+'%');await loadSecondary();inactive.status.textContent=t('saved');
 }
 async function operation(fn,card){if(actionBusy||running||secondarySaving||!ready)return;clearTimeout(secondaryTimer);secondaryDirty=false;actionBusy=true;permissions();card.status.textContent=t('loading');try{await fn();}catch(e){card.status.textContent=e.message;notice(e.message,'bad',15000);}finally{actionBusy=false;permissions();}}
 function download(blob,name){const url=URL.createObjectURL(blob),a=create('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
 async function exportSecondary(){if(secondaryDirty&&!await flushSecondary())return;const manifest=secondaryPayload?.manifest||{format:'bg24-map-database',version:1,settings:{rows:{},routes:[]},files:[],icons:[]};const zip=new JSZip();zip.file('project.json',JSON.stringify(manifest,null,2));for(const item of secondaryPayload?.files||[]){zip.file(item.path,await item.file.arrayBuffer());if(item.restorePath&&item.restoreFile)zip.file(item.restorePath,await item.restoreFile.arrayBuffer());}for(const item of secondaryPayload?.icons||[])zip.file(item.path,await item.file.arrayBuffer());download(await zip.generateAsync({type:'blob',compression:'STORE'}),'BG24-'+inactive.kind+'-library.zip');inactive.status.textContent=t('export');}
 for(const card of cards.values()){
  card.edit.onclick=async()=>{if(!await flush())return;const url=new URL(location.href);if(editor)url.searchParams.delete('scope');else url.searchParams.set('scope','shared');location.href=url.href;};card.save.onclick=()=>card.active?flush():flushSecondary();
  card.buttons.upload.onclick=()=>{if(card.kind==='shared'&&!editable)return;if(card.active){if(!editor){importRoutes();}else database.querySelector('.database-actions button:last-child')?.click();}else{importingScope=other;zipInput.click();}};
  card.buttons.export.onclick=()=>card.active?(!editor?exportRoutes():database.querySelector('.database-actions button:first-child')?.click()):operation(exportSecondary,card);
  card.buttons.clear.onclick=async()=>{if(card.kind==='shared'&&!editable)return;if(!confirm(t(card.kind)+'\n'+t('clearConfirm')))return;
   if(card.active){await clearActive();await flush();}else await operation(()=>mutateSecondary({format:'bg24-map-database',version:1,updated:new Date().toISOString(),settings:{rows:{},routes:[],aircraftFleet:[],cloudflareVFR:false},files:[],icons:[]},new Map()),card);
  };
 }
 zipInput.onchange=async()=>{const file=zipInput.files[0];zipInput.value='';if(!file||importingScope!==other||!confirm(t(inactive.kind)+'\n'+t('importConfirm')))return;await operation(async()=>{const {manifest,entries}=await readLibraryZIP(file);await mutateSecondary(manifest,entries);},inactive);};
 new MutationObserver(updateText).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});updateText();
 return {start,schedule,flush,editor,refresh:refreshLibrary,iconsChanged(){mergeIcons();for(const record of secondary)applySecondary(record);refreshLibrary();},baseChanged(){if(!ready)return;for(const r of secondary.filter(r=>r.group==='maps')){visible[r.id]=false;if(map.hasLayer(r.layer))map.removeLayer(r.layer);}schedule();renderSecondary();},selectedBasemap:()=>secondary.find(r=>r.group==='maps'&&(visible[r.id]??r.defaultVisible))||null,analysisLayers:()=>secondary.map(r=>r.layer),sharedLayers:()=>secondary.filter(r=>map.hasLayer(r.layer)).map(r=>r.layer)};
}
