const assert=require('node:assert/strict'),path=require('path'),esbuild=require('esbuild');
(async()=>{
 const built=await esbuild.build({entryPoints:[path.join(__dirname,'../source/account-cloud.js')],bundle:true,write:false,platform:'node',format:'cjs'}),Module=require('module'),module=new Module(__filename);module._compile(built.outputFiles[0].text,__filename);const {createCloud}=module.exports;
 const user={id:'00000000-0000-4000-8000-000000000001',email:'test@accounts.bg24.invalid',aud:'authenticated',created_at:new Date().toISOString()},objects=new Map();let saved={scope:'shared',manifest:{},revision:0},commits=0;
 const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}}),originalFetch=global.fetch;
 global.fetch=async(input,init={})=>{const url=new URL(typeof input==='string'?input:input.url),method=init.method||'GET',route=url.pathname;
  if(route==='/auth/v1/user')return json(user);
  if(route==='/rest/v1/profiles')return json({id:user.id,username:'test',full_name:'Test',role:'admin',status:'active'});
  if(route==='/rest/v1/map_libraries')return json([structuredClone(saved)]);
  if(route==='/rest/v1/rpc/save_map_library'){const body=JSON.parse(init.body);if(body.expected_revision!==saved.revision)return json({message:'CONFLICT'},409);saved={scope:'shared',manifest:body.payload,revision:saved.revision+1};commits++;return json(saved.revision);}
  const info=route.match(/^\/storage\/v1\/object\/info\/flight-library\/(.+)$/);if(info)return objects.has(info[1])?json({name:info[1],size:objects.get(info[1]).size}):json({message:'Not found',statusCode:'404'},404);
  const object=route.match(/^\/storage\/v1\/object\/(?:authenticated\/)?flight-library\/(.+)$/);if(object){const key=decodeURIComponent(object[1]);if(method==='POST'){let blob;if(init.body instanceof FormData){for(const value of init.body.values())if(value instanceof Blob)blob=value;}else if(init.body instanceof Blob)blob=init.body;if(!blob)throw Error('Unexpected upload body');objects.set(key,blob);return json({Key:'flight-library/'+key,Id:'file'});}if(!objects.has(key))return json({message:'Not found'},404);return new Response(objects.get(key));}
  throw Error('Unexpected request: '+method+' '+route);
 };
 const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({sub:user.id,exp:Math.floor(Date.now()/1000)+3600,aud:'authenticated'})).toString('base64url'),'dGVzdA'].join('.');
 const connect=async()=>{const cloud=createCloud({url:'https://test.supabase.co',publishableKey:'sb_publishable_test'});const {error}=await cloud.client.auth.setSession({access_token:token,refresh_token:'test-refresh'});if(error)throw error;await cloud.getProfile();return cloud;};
 let first,second;try{
  first=await connect();await first.loadLibrary('shared');const manifest={format:'bg24-map-database',version:1,files:[{id:'map1',name:'base.ms',path:'maps/ms/base.ms',keys:['ms:0']},{id:'marker1',name:'points.geojson',path:'markers/geojson/points.geojson',keys:['features']}],icons:[],settings:{rows:{}}},entries=new Map([['maps/ms/base.ms',new Blob(['<mapSources/>'])],['markers/geojson/points.geojson',new Blob(['{"type":"FeatureCollection","features":[]}'])]]);
  await first.saveLibrary('shared',manifest,entries);assert.equal(commits,1);assert.equal(saved.manifest.files.length,2);assert.equal(Object.keys(saved.manifest.cloudFiles).length,2);
  second=await connect();const restored=await second.loadLibrary('shared'),payload=await second.libraryPayload(restored);assert.equal(payload.files.length,2);assert.equal(payload.files[0].name,'base.ms');assert.equal(await payload.files[0].file.text(),'<mapSources/>');assert((await payload.files[1].file.text()).includes('FeatureCollection'));await second.saveLibrary('shared',restored,entries);assert.equal(objects.size,2);assert.equal(commits,2);
  console.log('PASS: actual Supabase SDK saves map + markers, new client reloads manifest + files, existing content deduplicated');
 }finally{first?.client.auth.stopAutoRefresh();second?.client.auth.stopAutoRefresh();global.fetch=originalFetch;}
})().catch(e=>{console.error(e);process.exitCode=1;});
