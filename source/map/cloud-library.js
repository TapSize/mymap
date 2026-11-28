import {readLibraryZIP} from './library-archive.js';
import JSZip from 'jszip';
import * as L from 'leaflet';
import {databaseEntries,validateManifest} from './project-database.js';
import {applyAppearance,decodeIcon} from './appearance.js';
import {uiIcon,iconButton} from './ui-design.js';
import {normalizePlanner} from './route-math.js';

const words={
 shared:['Общая база','Спільна база','Shared library','Bibliothèque commune'],personal:['Личная база','Особиста база','Personal library','Bibliothèque personnelle'],
 sharedHelp:['Материалы эскадрильи · видимость только для вас','Матеріали ескадрильї · видимість лише для вас','Squadron resources · your visibility settings','Ressources de l’escadrille · votre affichage'],personalHelp:['Ваши слои, метки и маршруты','Ваші шари, мітки та маршрути','Your layers, markers and routes','Vos couches, repères et routes'],
 globalEdit:['Общие изменения видны всем пользователям','Спільні зміни бачать усі користувачі','Shared edits apply to all users','Modifications communes pour tous'],edit:['Редактировать','Редагувати','Edit library','Modifier'],editing:['Редактирование','Редагування','Editing','Modification'],open:['Открыть для редактирования','Відкрити для редагування','Open editor','Ouvrir l’éditeur'],
 upload:['Загрузить библиотеку','Завантажити бібліотеку','Import library','Importer la bibliothèque'],export:['Экспортировать библиотеку','Експортувати бібліотеку','Export library','Exporter la bibliothèque'],clear:['Очистить библиотеку','Очистити бібліотеку','Clear library','Vider la bibliothèque'],save:['Сохранить','Зберегти','Save','Enregistrer'],
 loading:['Загрузка…','Завантаження…','Loading…','Chargement…'],saved:['Сохранено в аккаунте','Збережено в акаунті','Saved to account','Enregistré sur le compte'],empty:['В этом разделе пока нет объектов','У цьому розділі поки немає об’єктів','No items in this category','Aucun objet dans cette catégorie'],
 maps:['Карты','Карти','Maps','Cartes'],layers:['Слои','Шари','Layers','Couches'],markers:['Метки','Мітки','Markers','Repères'],routes:['Маршруты','Маршрути','Routes','Routes'],
 adminOnly:['Редактирование доступно только администратору','Редагування доступне лише адміністратору','Only administrators can edit this library','Modification réservée aux administrateurs'],
 clearConfirm:['Очистить эту библиотеку? Это изменение сохранится в аккаунте.','Очистити цю бібліотеку? Зміну буде збережено в акаунті.','Clear this library? This change will be saved to the account.','Vider cette bibliothèque ? La modification sera enregistrée sur le compte.'],
 importConfirm:['Заменить эту библиотеку содержимым ZIP?','Замінити цю бібліотеку вмістом ZIP?','Replace this library with the ZIP contents?','Remplacer cette bibliothèque par le contenu du ZIP ?'],readOnly:['Только просмотр','Лише перегляд','Read only','Lecture seule']
};
const create=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const iconFor=group=>({maps:'map',layers:'layers',markers:'markers',routes:'routes'}[group]);


export function createCloudLibrary({map,getSnapshot,hydrate,clearActive,language,importShared,notice,baseOff}){
 const cloud=parent.BGCloud,profile=parent.BG_ACCOUNT_PROFILE;if(!cloud||!profile)throw Error('Account required');
 const editor=new URLSearchParams(location.search).get('scope')==='shared',editable=profile.role==='admin';
 if(editor&&!editable)throw Error('Shared library: administrator only');
 const scope=editor?'shared':profile.id,other=editor?profile.id:'shared',t=k=>words[k]?.[['ru','uk','en','fr'].indexOf(language())]||k;
 const host=document.getElementById('libraryWorkspace'),database=document.getElementById('databasePanel');
 const cards=new Map();let ready=false,timer,running=false,again=false,conflict=false,secondary=[],secondaryPayload=null,visible={},actionBusy=false;
 const original=[...host.children],builtInBasemaps=!editor?document.querySelector('.basemaps'):null;const groupNames={shared:['maps','layers','markers'],personal:['markers','layers','routes']};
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
 database.hidden=true;active.content.append(database);
 // Reuse the complete existing editor: the same controls, file importers and appearance editors.
 for(const group of groupNames[active.kind])active.content.append(document.getElementById(group+'Section'));
 for(const node of original){if(node===database||node.classList.contains('library-section'))continue;if(node.classList.contains('remember'))node.hidden=true;else active.content.append(node);}
 document.getElementById('mapsSection').hidden=!editor;document.getElementById('routesSection').hidden=editor;
 for(const button of document.querySelectorAll('[data-workspace="planning"]'))button.hidden=editor;
 document.getElementById('ownMarkerButton').hidden=editor;

 function updateText(){
  for(const card of cards.values()){
   card.title.textContent=t(card.kind);card.description.textContent=t(card.kind==='shared'?(card.active?'globalEdit':'sharedHelp'):'personalHelp');card.tag.textContent=t(card.active?'editing':'readOnly');
   for(const key of ['upload','export','clear']){iconButton(card.buttons[key],key==='export'?'download':key==='clear'?'trash':'upload',t(key));card.buttons[key].title=t(key);card.buttons[key].ariaLabel=t(card.kind)+' · '+t(key);}
   card.edit.hidden=card.active||card.kind==='shared'&&!editable;iconButton(card.edit,'edit',t('open'));
   card.save.hidden=!card.active;iconButton(card.save,'save',t('save'));
  }renderSecondary();permissions();
 }
 function permissions(){for(const card of cards.values()){const canWrite=card.kind!=='shared'||editable;card.buttons.upload.disabled=card.buttons.clear.disabled=!canWrite||!ready||actionBusy||running;card.buttons.export.disabled=!ready||actionBusy||running;card.save.disabled=!ready||conflict||running||actionBusy;card.edit.disabled=!ready||actionBusy||running;if(!canWrite){card.buttons.upload.title=card.buttons.clear.title=t('adminOnly');}}}
 const secondaryID=kind=>kind==='shared'?'shared':'personal';
 function sync(record){
  const show=visible[record.id]??record.defaultVisible;
  if(show){if(record.group==='maps'){for(const other of secondary.filter(r=>r.group==='maps'&&r!==record)){visible[other.id]=false;if(map.hasLayer(other.layer))map.removeLayer(other.layer);}baseOff();}if(!map.hasLayer(record.layer))record.layer.addTo(map);}
  else if(map.hasLayer(record.layer))map.removeLayer(record.layer);
 }
 function visibilityChanged(){if(editor)BGStorage.setItem('bg24-shared-editor-visibility',JSON.stringify(visible));else schedule();renderSecondary();}
 function renderSecondary(){
  inactive.content.replaceChildren();
  for(const group of groupNames[inactive.kind]){
   const rows=secondary.filter(r=>r.group===group),details=create('details',undefined,'library-section secondary-category'),summary=create('summary'),toggle=create('input'),symbol=create('i',undefined,'section-symbol');details.dataset.group=group;details.open=BGStorage.getItem('bg24-map-open-'+inactive.kind+'-'+group)==='true';
   symbol.append(uiIcon(iconFor(group)));toggle.type='checkbox';toggle.checked=rows.some(r=>visible[r.id]??r.defaultVisible);toggle.disabled=!rows.length;toggle.ariaLabel=t(inactive.kind)+' · '+t(group);summary.append(toggle,symbol,create('span',t(group)),create('b',String(rows.length+(group==='maps'?3:0)).padStart(2,'0')));details.append(summary);
   toggle.onclick=e=>e.stopPropagation();toggle.onchange=()=>{for(const r of rows){visible[r.id]=toggle.checked;sync(r);}visibilityChanged();};
   details.ontoggle=()=>BGStorage.setItem('bg24-map-open-'+inactive.kind+'-'+group,String(details.open));
   const body=create('div',undefined,'secondary-category-body');if(group==='maps'&&builtInBasemaps)body.append(builtInBasemaps);if(!rows.length&&group!=='maps')body.append(create('div',t('empty'),'base-empty'));
   for(const r of rows){const card=create('section',undefined,'layer readonly-layer'+((visible[r.id]??r.defaultVisible)?'':' off'));card.style.setProperty('--layer-color',r.color||'#609eea');const head=create('div',undefined,'layer-head'),check=create('input'),name=create('span',r.name,'layer-name'),fit=create('button');check.type='checkbox';check.checked=visible[r.id]??r.defaultVisible;check.ariaLabel=t(inactive.kind)+' · '+r.name;check.onchange=()=>{visible[r.id]=check.checked;sync(r);visibilityChanged();};fit.type='button';fit.append(uiIcon('locate'));fit.title=r.name;fit.ariaLabel=r.name+' · ⌖';fit.onclick=()=>{const bounds=r.layer.getBounds?.()||r.bounds;if(bounds?.isValid?.())map.fitBounds(bounds,{padding:[35,35],maxZoom:16});};head.append(check,name,fit);card.append(head,create('div',r.type||t(group),'layer-type'));body.append(card);}
   details.append(body);inactive.content.append(details);
  }
 }
 async function removeSecondary(){for(const r of secondary)if(map.hasLayer(r.layer))map.removeLayer(r.layer);secondary=[];secondaryPayload=null;}
 async function loadSecondary(){
  await removeSecondary();const manifest=await cloud.loadLibrary(other);if(!manifest?.files){renderSecondary();return;}validateManifest(manifest);const payload=await cloud.libraryPayload(manifest);secondaryPayload=payload;const assets=new Map();
  for(const icon of payload.icons)assets.set(icon.id,{name:icon.name,dataURL:await decodeIcon(new File([icon.file],icon.name)),file:icon.file});
  for(const file of payload.files){const results=await importShared(file);for(const item of results.items){const key=file.id+'::'+item.key,row=manifest.settings.rows?.[key]||{},record={...item,...row,id:secondaryID(inactive.kind)+':'+key,appearance:row.appearance,featureOverrides:row.featureOverrides};
   record.opacity=Number.isFinite(row.opacity)?Math.max(0,Math.min(1,row.opacity)):1;record.color=/^#[0-9a-f]{6}$/i.test(row.color)?row.color:'#347ac4';record.colorEdited=row.colorEdited===true;record.group=record.role==='basemap'?'maps':record.layer.originalData?.features?.every(f=>['Point','MultiPoint'].includes(f.geometry?.type))?'markers':'layers';record.defaultVisible=record.group==='maps'?false:row.visible!==false;
   applyAppearance(record,assets);if(record.layer.setOpacity)record.layer.setOpacity(record.opacity??1);else record.layer.setStyle?.({opacity:record.opacity??1,color:record.color});secondary.push(record);
  }}
  if(editor){for(const route of normalizePlanner(manifest.settings).routes){const points=route.points.map(p=>[p.lat,p.lng]);if(!points.length)continue;const layer=L.featureGroup();L.polyline(points,{color:route.color||'#62a3e8',weight:3}).addTo(layer);for(const ll of points)L.circleMarker(ll,{radius:5,color:'#172a3c',fillColor:'#fff',fillOpacity:1,weight:2}).addTo(layer);secondary.push({id:'personal-route:'+route.id,name:route.name,type:'ROUTE',group:'routes',color:route.color,layer,defaultVisible:route.visible!==false});}}
  for(const r of secondary)sync(r);renderSecondary();
 }
 async function start(){
  for(const c of cards.values())c.status.textContent=t('loading');permissions();
  try{const manifest=await cloud.loadLibrary(scope);if(manifest?.files){validateManifest(manifest);visible=!editor?(manifest.settings.secondaryVisibility||Object.fromEntries(Object.entries(manifest.settings.sharedVisibility||{}).map(([k,v])=>['shared:'+k,v]))):JSON.parse(BGStorage.getItem('bg24-shared-editor-visibility')||'{}');await hydrate(await cloud.libraryPayload(manifest));}await loadSecondary();ready=true;for(const c of cards.values())c.status.textContent=t('saved');updateText();}
  catch(error){active.status.textContent=error.message;notice(error.message,'bad',18000);throw error;}
 }
 async function flush(){
  if(!ready||conflict)return false;if(running){again=true;return false;}clearTimeout(timer);running=true;permissions();active.status.textContent='↑ '+t('save');
  try{const snapshot=await getSnapshot();if(!editor)snapshot.settings.secondaryVisibility=visible;else{delete snapshot.settings.secondaryVisibility;delete snapshot.settings.sharedVisibility;BGStorage.setItem('bg24-shared-editor-visibility',JSON.stringify(visible));snapshot.settings.routes=[];snapshot.settings.aircraftFleet=[];snapshot.settings.myMarker=null;}const {manifest,entries}=await databaseEntries(snapshot);await cloud.saveLibrary(scope,manifest,entries,(sent,total)=>active.status.textContent='↑ '+Math.round(sent/total*100)+'%');active.status.textContent=t('saved')+' · '+new Date().toLocaleTimeString();return true;}
  catch(error){conflict=error.message?.includes('CONFLICT');active.status.textContent=error.message;notice(error.message,'bad',15000);return false;}
  finally{running=false;permissions();if(again){again=false;schedule();}}
 }
 function schedule(){if(!ready||conflict)return;clearTimeout(timer);timer=setTimeout(flush,2500);}
 async function mutateSecondary(manifest,entries){
  if(inactive.kind==='shared'&&!editable)throw Error(t('adminOnly'));
  if(inactive.kind==='shared'){manifest=structuredClone(manifest);manifest.settings.routes=[];manifest.settings.aircraftFleet=[];manifest.settings.myMarker=null;}
  await cloud.saveLibrary(other,manifest,entries,(sent,total)=>inactive.status.textContent='↑ '+Math.round(sent/total*100)+'%');await loadSecondary();inactive.status.textContent=t('saved');
 }
 async function operation(fn,card){if(actionBusy||running||!ready)return;actionBusy=true;permissions();card.status.textContent=t('loading');try{await fn();}catch(e){card.status.textContent=e.message;notice(e.message,'bad',15000);}finally{actionBusy=false;permissions();}}
 function download(blob,name){const url=URL.createObjectURL(blob),a=create('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
 async function exportSecondary(){const manifest=secondaryPayload?.manifest||{format:'bg24-map-database',version:1,settings:{rows:{},routes:[]},files:[],icons:[]};const zip=new JSZip();zip.file('project.json',JSON.stringify(manifest,null,2));for(const item of secondaryPayload?.files||[]){zip.file(item.path,await item.file.arrayBuffer());if(item.restorePath&&item.restoreFile)zip.file(item.restorePath,await item.restoreFile.arrayBuffer());}for(const item of secondaryPayload?.icons||[])zip.file(item.path,await item.file.arrayBuffer());download(await zip.generateAsync({type:'blob',compression:'STORE'}),'BG24-'+inactive.kind+'-library.zip');inactive.status.textContent=t('export');}
 for(const card of cards.values()){
  card.edit.onclick=async()=>{if(!await flush())return;const url=new URL(location.href);if(editor)url.searchParams.delete('scope');else url.searchParams.set('scope','shared');location.href=url.href;};card.save.onclick=flush;
  card.buttons.upload.onclick=()=>{if(card.kind==='shared'&&!editable)return;if(card.active)database.querySelector('.database-actions button:last-child')?.click();else{importingScope=other;zipInput.click();}};
  card.buttons.export.onclick=()=>card.active?database.querySelector('.database-actions button:first-child')?.click():operation(exportSecondary,card);
  card.buttons.clear.onclick=async()=>{if(card.kind==='shared'&&!editable)return;if(!confirm(t(card.kind)+'\n'+t('clearConfirm')))return;
   if(card.active){await clearActive();await flush();}else await operation(()=>mutateSecondary({format:'bg24-map-database',version:1,updated:new Date().toISOString(),settings:{rows:{},routes:[],aircraftFleet:[]},files:[],icons:[]},new Map()),card);
  };
 }
 zipInput.onchange=async()=>{const file=zipInput.files[0];zipInput.value='';if(!file||importingScope!==other||!confirm(t(inactive.kind)+'\n'+t('importConfirm')))return;await operation(async()=>{const {manifest,entries}=await readLibraryZIP(file);await mutateSecondary(manifest,entries);},inactive);};
 new MutationObserver(updateText).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});updateText();
 return {start,schedule,flush,editor,baseChanged(){if(!ready)return;for(const r of secondary.filter(r=>r.group==='maps')){visible[r.id]=false;if(map.hasLayer(r.layer))map.removeLayer(r.layer);}schedule();renderSecondary();},sharedLayers:()=>secondary.filter(r=>map.hasLayer(r.layer)).map(r=>r.layer)};
}
