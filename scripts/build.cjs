const fs=require('fs'),path=require('path'),cp=require('child_process');
const r=path.resolve(__dirname,'..'),src=path.join(r,'source/map');
let modules;try{modules=path.dirname(require.resolve('esbuild/package.json',{paths:[r]}));modules=path.dirname(modules);}catch{modules=path.resolve(r,'../geo-map/vendor-build/node_modules');}
const esbuild=require(path.join(modules,'esbuild'));
(async()=>{
 const options={bundle:true,nodePaths:[modules],write:false,target:['es2020'],legalComments:'inline',minify:true,format:'iife',platform:'browser'};
 for(const name of ['workspace','balance-workspace']){const bundle=await esbuild.build({...options,entryPoints:[path.join(r,'source/'+name+'.js')]});fs.writeFileSync(path.join(r,name+'.js'),bundle.outputFiles[0].text);}
 const library=await esbuild.build({...options,entryPoints:[path.join(r,'source/library/app.js')]});
 const libraryHtml=fs.readFileSync(path.join(r,'source/library/template.html'),'utf8').replace('__LIBRARY_CSS__',()=>fs.readFileSync(path.join(r,'source/library/style.css'),'utf8')).replace('__LIBRARY_APP__',()=>library.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'));
 fs.writeFileSync(path.join(r,'modules/pdf-library.html'),libraryHtml);
 const worker=await esbuild.build({...options,entryPoints:[path.join(src,'db-worker.js')]}),app=await esbuild.build({...options,entryPoints:[path.join(src,'app.js')]});
 const account=await esbuild.build({...options,entryPoints:[path.join(r,'source/accounts.js')]});fs.writeFileSync(path.join(r,'account.js'),account.outputFiles[0].text);fs.copyFileSync(path.join(r,'source/accounts.css'),path.join(r,'account.css'));
 const workerCode=fs.readFileSync(path.join(modules,'sql.js/dist/sql-wasm-inline.js'),'utf8')+'\n'+worker.outputFiles[0].text;
 let css=fs.readFileSync(path.join(modules,'leaflet/dist/leaflet.css'),'utf8');css=css.replace(/url\(images\/([^\)]+)\)/g,(_,name)=>'url(data:image/png;base64,'+fs.readFileSync(path.join(modules,'leaflet/dist/images',name)).toString('base64')+')');
 let html=fs.readFileSync(path.join(src,'template.html'),'utf8').replace('__LEAFLET_CSS__',css).replace('__ROUTE_CSS__',()=>fs.readFileSync(path.join(src,'route-style.css'),'utf8')).replace('__LOGO__','data:image/png;base64,'+fs.readFileSync(path.join(src,'logo.png')).toString('base64')).replace('__WORKER__',Buffer.from(workerCode).toString('base64')).replace('__APP__',()=>app.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'));
 const icons={CLOSE:'M6 6l12 12M18 6 6 18',UPLOAD:'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',LAYERS:'m12 3 10 6-10 6L2 9l10-6ZM3 14l9 5 9-5M3 18l9 5 9-5',MENU:'M3 6h18M3 12h18M3 18h18',PLUS:'M12 4v16M4 12h16',MINUS:'M4 12h16',FIT:'M12 2v5m0 10v5M2 12h5m10 0h5M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0',HOME:'m3 11 9-8 9 8M6 10v11h12V10M10 21v-7h4v7',FULLSCREEN:'m9 9-6-6m0 5V3h5m7 6 6-6m-5 0h5v5M9 15l-6 6m5 0H3v-5m12-1 6 6m0-5v5h-5'};
 for(const [name,d]of Object.entries(icons))html=html.replaceAll('__ICON_'+name+'__','<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+d+'"/></svg>');
 html=html.replace(/Map Studio/g,'MAP MANAGER').replace(/MAP STUDIO/g,'MAP MANAGER');
 html=html.replace('</head>','<style>body.suite-embedded>.header{display:none}body.suite-embedded .app{height:100dvh}body.suite-embedded .sidebar{padding-top:16px}body.suite-embedded .heading-row h1{font-size:22px}body.suite-embedded button{min-height:40px}@media(max-width:760px){body.suite-embedded .sidebar{top:0;height:100dvh;max-height:100dvh}body.suite-embedded .app{height:100dvh}}.suite-map-actions{position:absolute;right:12px;bottom:50px;z-index:790}.suite-map-actions button{background:var(--surface);border:1px solid var(--line);color:var(--accent);box-shadow:0 3px 20px #00152b20}</style></head>');
 fs.writeFileSync(path.join(r,'modules/map-manager.html'),html);
 const names=fs.readdirSync(path.join(r,'StandartIcons')).filter(n=>/\.(png|jpe?g|webp|gif)$/i.test(n)).sort();fs.writeFileSync(path.join(r,'StandartIcons/manifest.json'),JSON.stringify(names,null,2));
 cp.execFileSync('python',[path.join(__dirname,'integrate.py')],{stdio:'inherit'});
 console.log('Built unified flight system with '+names.length+' icons');
})();
