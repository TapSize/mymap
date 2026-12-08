// Loaded before any module code. Old unscoped caches are intentionally not imported.
(()=>{
 let frame=window,account='';for(let i=0;i<6;i++){try{if(frame.BG_ACCOUNT_ID){account=frame.BG_ACCOUNT_ID;break;}if(frame===frame.parent)break;frame=frame.parent;}catch{break;}}
 if(window!==window.top&&!account){location.replace(new URL('../index.html',location.href));throw Error('Account required');}
 const native=window.localStorage;
 const current=()=>account||window.BG_ACCOUNT_ID||'';
 const prefix=()=>{const id=current();if(!id)throw Error('Account required');return 'bg24:user:'+id+':';};
 window.BGStorage={getItem:key=>native.getItem(prefix()+key),setItem(key,value){const path=prefix()+key,text=String(value);if(native.getItem(path)===text)return;native.setItem(path,text);try{window.top.postMessage({type:'bg-workspace-dirty'},location.origin);}catch{}},removeItem(key){const path=prefix()+key;if(native.getItem(path)===null)return;native.removeItem(path);try{window.top.postMessage({type:'bg-workspace-dirty'},location.origin);}catch{}}};
 window.BGReadWorkspace=()=>{const data={},p=prefix();for(let i=0;i<native.length;i++){const key=native.key(i);if(key.startsWith(p)){const name=key.slice(p.length);if(!name.startsWith('bg24-map'))data[name]=native.getItem(key);}}return data;};
 window.BGRestoreWorkspace=data=>{const p=prefix();const keys=[];for(let i=0;i<native.length;i++){const key=native.key(i);if(key.startsWith(p)&&!key.slice(p.length).startsWith('bg24-map'))keys.push(key);}for(const key of keys)native.removeItem(key);for(const [key,value]of Object.entries(data||{})){if(typeof value==='string'&&!key.startsWith('bg24-map')&&key.length<120)native.setItem(p+key,value);}};
})();
