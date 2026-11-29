import {createClient} from '@supabase/supabase-js';
import {Upload} from 'tus-js-client';
import {sha256} from '@noble/hashes/sha2.js';

export const loginEmail=username=>username.toLowerCase()+'@accounts.bg24.invalid';
export const isActive=p=>p&&(p.status==='active'||p.status==='frozen'&&p.frozen_until&&Date.parse(p.frozen_until)<=Date.now());
export const canEditShared=p=>isActive(p)&&p.role==='admin';
export const canViewManagement=p=>isActive(p)&&['admin','moderator'].includes(p.role);
export const canManage=p=>isActive(p)&&p.role==='admin';
export function createCloud(config){
 const key=config.publishableKey||config.anonKey;
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(config.url)||!key)return null;
 if(key.startsWith('sb_secret_'))throw Error('Secret key must never be used in the browser');
 try{const body=JSON.parse(atob(key.split('.')[1]||''));if(body.role==='service_role')throw Error('service_role is forbidden in browser configuration');}catch(e){if(e.message.includes('forbidden'))throw e;}
 const client=createClient(config.url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:'bg24-auth-session'}});
 let profile=null,workspaceRevision=0,conflict=false;
 async function checked(result){if(result.error)throw result.error;return result.data;}
 async function getProfile(){const user=(await checked(await client.auth.getUser())).user;if(!user)return null;profile=await checked(await client.from('profiles').select('*').eq('id',user.id).single());return profile;}
 async function loadWorkspace(){const row=await checked(await client.from('workspaces').select('*').eq('user_id',profile.id).maybeSingle());workspaceRevision=row?.revision||0;conflict=false;return row?.data||{};}
 async function saveWorkspace(data){if(conflict)throw Error('CONFLICT: reload to restore cloud state');try{workspaceRevision=await checked(await client.rpc('save_workspace',{payload:data,expected_revision:workspaceRevision}));}catch(e){if(e.message?.includes('CONFLICT'))conflict=true;throw e;}}
 const libraries=new Map();
 async function loadLibrary(scope){const row=await checked(await client.from('map_libraries').select('*').eq('scope',scope).maybeSingle());libraries.set(scope,{revision:row?.revision||0,conflict:false,known:new Set(Object.values(row?.manifest?.cloudFiles||{}))});return row?.manifest||null;}
 async function download(path){return checked(await client.storage.from('flight-library').download(path));}
 async function upload(path,blob,onProgress){
  const existing=await client.storage.from('flight-library').info(path);if(existing.data)return;
  if(blob.size<6*1024*1024){const result=await client.storage.from('flight-library').upload(path,blob,{upsert:false,contentType:blob.type||'application/octet-stream'});if(result.error&&String(result.error.statusCode)!=='409'&&!/already exists/i.test(result.error.message))throw result.error;return;}
  const {data}=await client.auth.getSession();if(!data.session)throw Error('Sign in required');
  await new Promise((resolve,reject)=>{const upload=new Upload(blob,{endpoint:config.url.replace(/\/$/,'').replace('.supabase.co','.storage.supabase.co')+'/storage/v1/upload/resumable',chunkSize:6*1024*1024,retryDelays:[0,1000,3000,5000],headers:{authorization:'Bearer '+data.session.access_token,apikey:key},metadata:{bucketName:'flight-library',objectName:path,contentType:blob.type||'application/octet-stream',cacheControl:'3600'},removeFingerprintOnSuccess:true,storeFingerprintForResuming:false,onProgress,onError:async error=>{const result=await client.storage.from('flight-library').info(path);result.data?resolve():reject(error);},onSuccess:resolve});upload.start();});
 }
 async function saveLibrary(scope,manifest,entries,onProgress){
  if(scope!=='shared'){manifest={...manifest,files:[],icons:[],cloudFiles:{},settings:{...manifest.settings,rows:{},myMarker:null}};entries=new Map();}
  const state=libraries.get(scope);if(!state||state.conflict)throw Error('CONFLICT: reload library before saving');
  const previous=state.paths||{};const paths={};
  // Manifest is committed after every file is uploaded. Interrupted uploads never replace a valid library.
  for(const [name,blob]of entries){if(name==='project.json')continue;const old=previous[name];if(old?.blob===blob){paths[name]=old;continue;}const hash=sha256.create(),reader=blob.stream().getReader();try{while(true){const {value,done}=await reader.read();if(done)break;hash.update(value);}}finally{reader.releaseLock();}const hex=Array.from(hash.digest(),b=>b.toString(16).padStart(2,'0')).join(''),object=scope+'/'+hex;if(!state.known.has(object)){await upload(object,blob,onProgress);state.known.add(object);}paths[name]={object,blob};}
  const stored={...manifest,cloudFiles:Object.fromEntries(Object.entries(paths).map(([name,value])=>[name,value.object]))};
  try{state.revision=await checked(await client.rpc('save_map_library',{library_scope:scope,payload:stored,expected_revision:state.revision}));state.paths=paths;}catch(e){if(e.message?.includes('CONFLICT'))state.conflict=true;throw e;}
 }
 async function libraryPayload(manifest){
  if(!manifest?.files)return null;
  const read=async path=>{const object=manifest.cloudFiles?.[path];if(typeof object!=='string')throw Error('Missing cloud file: '+path);return download(object);};
  const files=[],icons=[];for(const item of manifest.files)files.push({...item,file:await read(item.path),restoreFile:item.restorePath?await read(item.restorePath):null});for(const item of manifest.icons)icons.push({...item,file:await read(item.path)});return {manifest,files,icons};
 }
 async function storageUsage(){return checked(await client.rpc('admin_storage_usage'));}
 async function users(){return checked(await client.from('profiles').select('id,username,full_name,role,status,reason,frozen_until,created_at,approved_at').order('created_at',{ascending:false}));}
 async function action(id,operation,reason='',until=null){if(operation==='reject'){await checked(await client.functions.invoke('reject-registration',{body:{target_id:id,reason}}));}else await checked(await client.rpc('admin_action',{target_id:id,operation,explanation:reason,until_time:until}));}
 return {client,get profile(){return profile;},getProfile,loadWorkspace,saveWorkspace,loadLibrary,saveLibrary,libraryPayload,download,users,action,storageUsage,
  async signIn(username,password){await checked(await client.auth.signInWithPassword({email:loginEmail(username),password}));return getProfile();},
  async signUp(name,username,password){await checked(await client.auth.signUp({email:loginEmail(username),password,options:{data:{full_name:name.trim(),username:username.toLowerCase()}}}));return getProfile();},
  async signOut(){profile=null;await checked(await client.auth.signOut());}
 };
}
