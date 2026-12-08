const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),vm=require('vm');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const shell=read('index.html');
for(const name of ['WEIGHT &amp; BALANCE','CIRCUIT FLYING','MAP MANAGER','LIBRARY'])assert(shell.includes(name),name);
for(const page of ['weight-balance','circuit-flying','map-manager','pdf-library'])assert(fs.existsSync(path.join(root,'modules',page+'.html')));
for(const id of ['navLibrary','libraryModule','navMap','mapModule','suiteLanguage','suiteTheme'])assert(shell.includes('id="'+id+'"'));
assert(shell.includes("next==='map'"));assert(shell.includes("event.origin")||read('source/map/app.js').includes('event.origin!==location.origin'));
assert(shell.includes("postMessage(msg,location.origin)"));
for(const name of ['index.html',...fs.readdirSync(path.join(root,'modules')).filter(n=>n.endsWith('.html')).map(n=>'modules/'+n)]){
 const html=read(name);assert(!/__(?:APP|WORKER|LOGO|LEAFLET_CSS|ROUTE_CSS|ICON_\w+|BALANCE_DOC|CIRCUIT_DOC)__/.test(html),name+' unresolved placeholder');
 const scripts=[...html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)].filter(m=>!m[1]||!m[1].includes('type=')||/type=["'](?:text|application)\/javascript["']/.test(m[1])).map(m=>m[2]).filter(s=>s.trim());
 for(const script of scripts){try{new vm.Script(script,{filename:name});}catch(e){throw Error(name+': '+e.message);}}
 assert(!/file:\/\/|C:\\\\Users|D:\\\\Macros/.test(html),name+' absolute local dependency');
}
const icons=JSON.parse(read('StandartIcons/manifest.json'));assert(icons.length>=30);for(const name of icons)assert(fs.existsSync(path.join(root,'StandartIcons',name)));
assert(read('source/map/source-fetch.js').includes("new URL('../StandartIcons/manifest.json',location.href)"));
assert(!shell.includes('srcdoc=balanceDocument'));assert(!shell.includes('srcdoc=circuitDocument'));
assert(read('.github/workflows/pages.yml').includes('actions/deploy-pages@v4'));
console.log('PASS: four sections, local relative assets, all HTML scripts compile, shared controls, static icon manifest, GitHub Pages workflow');

assert(/account\.js\?v=[a-f0-9]{12}/.test(shell));assert(/map-manager\.html\?v=[a-f0-9]{12}/.test(shell));

for(const page of ['index.html','modules/weight-balance.html','modules/circuit-flying.html','modules/map-manager.html','modules/pdf-library.html']){
 const html=read(page);assert.equal((html.match(/id="suite-design-css"/g)||[]).length,1,page);assert.equal((html.match(/id="suite-design-js"/g)||[]).length,1,page);
}
new vm.Script(read('suite-design.js'));console.log('PASS: shared themes and icon controls installed once in all five documents');

assert(read('source/library/app.js').includes('Пошук у всій бібліотеці'));assert(read('source/library/app.js').includes('Файли:'));assert(read('source/accounts.css').includes('#authView[hidden]{display:none!important}'));assert(shell.includes("location.hash==='#library'"));assert(shell.includes("['navLibrary','library']"));assert(/pdf-library\.html\?v=[a-f0-9]{12}/.test(shell));console.log('PASS: Library navigation, release cache hash, UTF-8 text and mobile auth visibility');

for(const asset of ['workspace.js','workspace.css','balance-workspace.js','balance-workspace.css'])assert(fs.existsSync(path.join(root,asset)),asset);
assert(shell.includes('BGNavigate=navigate'));assert(shell.includes("'#home'"));assert(shell.includes('workspace.js?v='));assert(read('account.js').includes('BGHome'));new vm.Script(read('workspace.js'));new vm.Script(read('balance-workspace.js'));console.log('PASS: home workspace assets, authenticated startup, canonical navigation and balance adapter compile');
