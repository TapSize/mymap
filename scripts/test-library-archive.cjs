const assert=require('node:assert/strict'),path=require('path'),esbuild=require('esbuild'),JSZip=require('jszip');
(async()=>{
 const built=await esbuild.build({entryPoints:[path.join(__dirname,'../source/map/library-archive.js')],bundle:true,write:false,platform:'node',format:'cjs'}),Module=require('module'),mod=new Module(__filename);mod._compile(built.outputFiles[0].text,__filename);const {readLibraryZIP}=mod.exports;
 const manifest={format:'bg24-map-database',version:1,files:[{id:'test',name:'layer.geojson',path:'layers/geojson/test.geojson',keys:['features']}],icons:[],settings:{rows:{},routes:[]}};
 async function archive(m){const zip=new JSZip();zip.file('project.json',JSON.stringify(m));zip.file('layers/geojson/test.geojson','{"type":"FeatureCollection","features":[]}');return new File([await zip.generateAsync({type:'uint8array'})],'test.zip');}
 const restored=await readLibraryZIP(await archive(manifest));assert.equal(restored.manifest.files[0].name,'layer.geojson');assert.equal((await restored.entries.get('layers/geojson/test.geojson').text()).includes('FeatureCollection'),true);
 await assert.rejects(()=>readLibraryZIP(archiveBad()),/Corrupted zip/);
 function archiveBad(){return new File([new Uint8Array([1,2,3])],'bad.zip');}
 const traversal=structuredClone(manifest);traversal.files[0].path='../outside';await assert.rejects(async()=>readLibraryZIP(await archive(traversal)),/Invalid database path/);
 console.log('PASS: library ZIP round trip, manifest validation, corrupt archive and path traversal rejection');
})().catch(error=>{console.error(error);process.exitCode=1;});
