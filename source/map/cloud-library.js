import {databaseEntries,validateManifest} from './project-database.js';
import {applyAppearance,decodeIcon} from './appearance.js';
const labels={shared:['ОБЩАЯ БИБЛИОТЕКА','СПІЛЬНА БІБЛІОТЕКА','SHARED LIBRARY','BIBLIOTHÈQUE COMMUNE'],personal:['ЛИЧНАЯ БИБЛИОТЕКА','ОСОБИСТА БІБЛІОТЕКА','PERSONAL LIBRARY','BIBLIOTHÈQUE PERSONNELLE'],edit:['Редактировать общую базу','Редагувати спільну базу','Edit shared library','Modifier la bibliothèque commune'],back:['Вернуться в личное пространство','До особистого простору','Back to personal workspace','Retour à l’espace personnel'],save:['Сохранить в аккаунте','Зберегти в акаунті','Save to account','Enregistrer sur le compte'],reload:['Загрузить из облака','Завантажити з хмари','Load from cloud','Charger depuis le cloud'],loading:['Загрузка библиотеки…','Завантаження бібліотеки…','Loading library…','Chargement…'],saved:['Сохранено в облаке','Збережено у хмарі','Saved to cloud','Enregistré dans le cloud'],empty:['Общая база пока пуста','Спільна база поки порожня','The shared library is empty','La bibliothèque commune est vide'],maps:['Карты','Карти','Maps','Cartes'],layers:['Слои','Шари','Layers','Couches'],markers:['Метки','Мітки','Markers','Repères']};
export function createCloudLibrary({map,getSnapshot,hydrate,language,importShared,notice,baseOff}){
 const cloud=parent.BGCloud,profile=parent.BG_ACCOUNT_PROFILE;
 if(!cloud||!profile)throw Error('Account required');
 const editor=new URLSearchParams(location.search).get('scope')==='shared';
 const editable=['admin','moderator'].includes(profile.role),scope=editor?'shared':profile.id;
 if(editor&&!editable)throw Error('Shared library: permission denied');
 const t=k=>labels[k]?.[['ru','uk','en','fr'].indexOf(language())]||k;
 const create=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
 const host=document.getElementById('libraryWorkspace'),section=create('section',null,'cloud-shared'),head=create('div',null,'cloud-library-head'),title=create('h3'),status=create('p',null,'cloud-library-status'),actions=create('div',null,'cloud-library-actions'),content=create('div');
 head.append(title);section.append(head,actions,status,content);host.prepend(section);
 const saveButton=create('button'),reloadButton=create('button');actions.append(saveButton,reloadButton);
 if(editable){const edit=create('button');edit.textContent=t(editor?'back':'edit');edit.onclick=()=>{if(!confirm('Несохранённые изменения останутся в локальном кэше. Продолжить?'))return;const url=new URL(location.href);if(editor)url.searchParams.delete('scope');else url.searchParams.set('scope','shared');location.href=url.href;};actions.append(edit);}
 if(!editor){const personal=create('h3',t('personal'),'cloud-personal-title');section.after(personal);document.getElementById('mapsSection').hidden=true;document.getElementById('addBasemap')?.closest('.upload-card')?.remove();}
 else {document.getElementById('routesSection').hidden=true;for(const b of document.querySelectorAll('[data-workspace="planning"]'))b.hidden=true;}
 let ready=false,timer,running=false,again=false,conflict=false,shared=[];
 const prefs=()=>{try{return JSON.parse(BGStorage.getItem('bg24-map-shared-visible')||'{}');}catch{return {};}};
 let visible=prefs();
 function render(){title.textContent=t('shared')+(editor?' · EDIT':'');saveButton.textContent=t('save');reloadButton.textContent=t('reload');content.replaceChildren();if(editor)return;if(!shared.length){content.append(create('p',t('empty')));return;}
  for(const group of ['maps','layers','markers']){const details=create('details'),summary=create('summary',t(group));details.append(summary);details.open=true;const rows=shared.filter(r=>r.group===group);if(!rows.length)continue;
   const toggle=create('input');toggle.type='checkbox';toggle.checked=rows.some(r=>visible[r.id]!==false);toggle.ariaLabel=t(group);summary.prepend(toggle);toggle.onchange=()=>{for(const r of rows){visible[r.id]=toggle.checked;sync(r);}BGStorage.setItem('bg24-map-shared-visible',JSON.stringify(visible));schedule();render();};toggle.onclick=e=>e.stopPropagation();
   for(const r of rows){const row=create('label',null,'shared-layer-row'),check=create('input'),text=create('span',r.name);check.type='checkbox';check.checked=visible[r.id]!==false;check.onchange=()=>{visible[r.id]=check.checked;sync(r);BGStorage.setItem('bg24-map-shared-visible',JSON.stringify(visible));schedule();};row.append(check,text);details.append(row);}content.append(details);
  }
 }
 function sync(record){if(visible[record.id]!==false){if(record.group==='maps'){for(const other of shared.filter(r=>r.group==='maps'&&r!==record)){visible[other.id]=false;if(map.hasLayer(other.layer))map.removeLayer(other.layer);}baseOff();}if(!map.hasLayer(record.layer))record.layer.addTo(map);}else if(map.hasLayer(record.layer))map.removeLayer(record.layer);}
 async function loadShared(){
  const manifest=await cloud.loadLibrary('shared');if(!manifest?.files)return;validateManifest(manifest);
  const payload=await cloud.libraryPayload(manifest),assets=new Map();for(const icon of payload.icons)assets.set(icon.id,{name:icon.name,dataURL:await decodeIcon(new File([icon.file],icon.name)),file:icon.file});
  for(const file of payload.files){const results=await importShared(file);for(const item of results.items){const id=file.id+'::'+item.key,row=manifest.settings.rows?.[id]||{},record={...item,...row,id,appearance:row.appearance,featureOverrides:row.featureOverrides};const group=record.role==='basemap'?'maps':record.layer.originalData?.features?.every(f=>['Point','MultiPoint'].includes(f.geometry?.type))?'markers':'layers';record.group=group;applyAppearance(record,assets);if(record.layer.setOpacity)record.layer.setOpacity(record.opacity??1);else record.layer.setStyle?.({opacity:record.opacity??1,color:record.color});shared.push(record);}}
  const maps=shared.filter(r=>r.group==='maps');if(maps.length&&!maps.some(r=>Object.hasOwn(visible,r.id)))for(const r of maps)visible[r.id]=false;
  for(const record of shared)sync(record);
 }
 async function start(){status.textContent=t('loading');saveButton.disabled=true;try{
  const manifest=await cloud.loadLibrary(scope);if(manifest?.files){validateManifest(manifest);if(!editor)visible=manifest.settings.sharedVisibility||{};const payload=await cloud.libraryPayload(manifest);await hydrate(payload);}
  if(!editor)await loadShared();ready=true;status.textContent=t('saved');saveButton.disabled=false;render();
 }catch(e){status.textContent=e.message;notice(e.message,'bad',15000);throw e;}}
 async function flush(){if(!ready||conflict)return;if(running){again=true;return;}running=true;status.textContent='↑ '+t('save');saveButton.disabled=true;try{
  const snapshot=await getSnapshot();snapshot.settings.sharedVisibility=visible;
  if(editor){snapshot.settings.routes=[];snapshot.settings.aircraftFleet=[];snapshot.settings.myMarker=null;}
  const {manifest,entries}=await databaseEntries(snapshot);await cloud.saveLibrary(scope,manifest,entries,(sent,total)=>status.textContent='↑ '+Math.round(sent/total*100)+'%');status.textContent=t('saved')+' · '+new Date().toLocaleTimeString();
 }catch(e){conflict=e.message?.includes('CONFLICT');status.textContent=e.message;notice(e.message,'bad',15000);}finally{running=false;saveButton.disabled=conflict;if(again){again=false;schedule();}}}
 function schedule(){if(!ready||conflict)return;clearTimeout(timer);timer=setTimeout(flush,2500);}
 saveButton.onclick=flush;reloadButton.onclick=()=>{if(confirm('Заменить текущее состояние облачной версией?'))location.reload();};
 const observer=new MutationObserver(render);observer.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});render();
 return {start,schedule,flush,editor,baseChanged(){if(!ready)return;for(const r of shared.filter(r=>r.group==='maps')){visible[r.id]=false;if(map.hasLayer(r.layer))map.removeLayer(r.layer);}schedule();render();},sharedLayers:()=>shared.filter(r=>map.hasLayer(r.layer)).map(r=>r.layer)};
}
