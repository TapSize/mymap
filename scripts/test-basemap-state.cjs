const assert=require('node:assert/strict'),esbuild=require('esbuild');
(async()=>{const b=await esbuild.build({entryPoints:['source/map/basemap-state.js'],bundle:true,write:false,format:'cjs',platform:'node'}),m={exports:{}};new Function('module','exports',b.outputFiles[0].text)(m,m.exports);const {syncBasemapLayers}=m.exports;
 const present=new Set(),map={hasLayer:l=>present.has(l),removeLayer:l=>present.delete(l)},layer=name=>({name,addTo(){present.add(this);return this;}}),builtins={standard:layer('standard'),satellite:layer('satellite'),labels:layer('labels')},vfr={id:'shared:cloudflare_vfr',name:'VFR',layer:layer('VFR')};
 const settings={map,builtins,records:[],base:'hybrid'};
 // Startup first paints saved online background, then restores the async shared library.
 syncBasemapLayers(settings);assert(present.has(builtins.satellite)&&present.has(builtins.labels));vfr.layer.addTo(map);
 for(let i=0;i<4;i++){const selected=syncBasemapLayers({...settings,sharedBasemap:vfr});assert.equal(selected.name,'VFR');assert.equal(selected.builtin,null);assert.deepEqual([...present],[vfr.layer]);}
 // Disabling VFR restores the saved fallback; switching online bases also clears labels.
 map.removeLayer(vfr.layer);syncBasemapLayers(settings);assert(present.has(builtins.satellite)&&present.has(builtins.labels));syncBasemapLayers({...settings,base:'standard'});assert.deepEqual([...present],[builtins.standard]);
 // A local map cannot cover a restored shared map either.
 const local={id:'local',role:'basemap',name:'Local',layer:layer('local')};local.layer.addTo(map);vfr.layer.addTo(map);syncBasemapLayers({...settings,records:[local],base:'custom:local',sharedBasemap:vfr});assert(!present.has(local.layer));assert(present.has(vfr.layer));assert.equal(local.visible,false);
 map.removeLayer(vfr.layer);syncBasemapLayers({...settings,records:[local],base:'custom:local'});assert.deepEqual([...present],[local.layer]);assert.equal(local.visible,true);syncBasemapLayers({...settings,records:[local],base:'custom:local',mapsVisible:false});assert.equal(present.size,0);
 console.log('PASS: restored VFR survives repeated sidebar/theme refreshes; online fallback, local maps and visibility reconcile consistently');
})().catch(e=>{console.error(e);process.exitCode=1;});
