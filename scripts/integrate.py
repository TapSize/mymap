from pathlib import Path
import re,json,hashlib
r=Path(__file__).resolve().parents[1]
release=json.loads((r/'version.json').read_text(encoding='utf-8'))['version']
for name in ['weight-balance.html','circuit-flying.html']:
    p=r/'modules'/name
    doc=p.read_text(encoding='utf-8')
    marker='<style id="suite-touch">button,input,select,summary{scroll-margin-top:180px}button,summary{touch-action:manipulation}@media(pointer:coarse){button,select,input:not([type=checkbox]):not([type=range]){min-height:44px}input[type=checkbox]{min-width:19px;min-height:19px}}</style>'
    if 'id="suite-touch"' not in doc:p.write_text(doc.replace('</head>',marker+'</head>',1),encoding='utf-8')
# Apply the same external design system to every module, including prebuilt flight pages.
design_version=hashlib.sha256((r/'suite-design.css').read_bytes()+(r/'suite-design.js').read_bytes()).hexdigest()[:12]
def design_assets(doc,prefix):
    doc=re.sub(r'<link id="suite-design-css"[^>]*>|<script id="suite-design-js"[^>]*></script>','',doc)
    return doc.replace('</head>','<link id="suite-design-css" rel="stylesheet" href="'+prefix+'suite-design.css?v='+design_version+'&release='+release+'"><script id="suite-design-js" defer src="'+prefix+'suite-design.js?v='+design_version+'&release='+release+'"></script></head>',1)
for module in ['weight-balance.html','circuit-flying.html','map-manager.html','pdf-library.html']:
    p=r/'modules'/module
    p.write_text(design_assets(p.read_text(encoding='utf-8'),'../'),encoding='utf-8')
s=(r/'shell-source.html').read_text(encoding='utf-8')
s=s.replace('<title>BORDER GUARD 24 SQUADRON · Flight preparation</title>','<title>BORDER GUARD 24 SQUADRON · Flight preparation system</title>')
s=s.replace('</nav></header>','''<button id="navMap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5Zm6-2v16m6-14v16"/></svg>MAP MANAGER</button></nav></header>''',1)
s=s.replace('</main><footer','''<section id="mapSection" hidden><iframe class="module map-module" id="mapModule" title="MAP MANAGER" allow="fullscreen; geolocation" allowfullscreen></iframe></section></main><footer''',1)
s=s.replace("circuitLoaded=false,theme='light'","circuitLoaded=false,mapLoaded=false,theme='dark'")
s=s.replace("if(circuitLoaded)byId('circuitModule').contentWindow?.postMessage(msg,'*');","if(circuitLoaded)byId('circuitModule').contentWindow?.postMessage(msg,'*');if(mapLoaded)byId('mapModule').contentWindow?.postMessage(msg,location.origin);")
s=s.replace("byId('circuitSection').hidden=next!=='circuit';","byId('circuitSection').hidden=next!=='circuit';byId('mapSection').hidden=next!=='map';document.body.classList.toggle('map-active',next==='map');")
s=s.replace("['navCircuit','circuit']]","['navCircuit','circuit'],['navMap','map']]")
s=s.replace("if(next!=='circuit')byId", "if(next==='map'&&!mapLoaded){mapLoaded=true;byId('mapModule').src='./modules/map-manager.html';}if(next!=='circuit')byId")
s=s.replace("next==='circuit'?'#circuit-flying':'#weight-balance'","next==='map'?'#map-manager':next==='circuit'?'#circuit-flying':'#weight-balance'")
s=s.replace("byId('navBalance').onclick", "byId('navMap').onclick=()=>navigate('map');byId('mapModule').onload=broadcast;byId('balanceModule').onload=broadcast;byId('circuitModule').onload=broadcast;byId('navBalance').onclick",1)
s=s.replace("if(!isBalance&&!isCircuit)return;const d=e.data;", "const isMap=e.source===byId('mapModule').contentWindow;if(!isBalance&&!isCircuit&&!isMap)return;const d=e.data;if(isMap&&d?.type==='suite-ready'){broadcast();return;}if(isMap&&d?.type==='suite-settings-change'){if(['ru','uk','en','fr'].includes(d.language))language=d.language;if(['light','dark'].includes(d.theme))theme=d.theme;settings();return;}if(isMap)return;")
s=s.replace("if(location.hash==='#circuit-flying')navigate('circuit');", "function routeHash(){navigate(location.hash==='#map-manager'?'map':location.hash==='#circuit-flying'?'circuit':'balance');}addEventListener('hashchange',routeHash);routeHash();")
# Fourth module: PDF Library, lazy-loaded after account authorization.
s=s.replace('</nav></header>','<button id="navLibrary"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 7V4h6l2 3h10v14H3V7Zm4 5h10m-10 4h7"/></svg>LIBRARY</button></nav></header>',1)
s=s.replace('</main><footer','<section id="librarySection" hidden><iframe class="module library-module" id="libraryModule" title="LIBRARY"></iframe></section></main><footer',1)
s=s.replace("mapLoaded=false,theme=", "mapLoaded=false,libraryLoaded=false,theme=")
s=s.replace("if(mapLoaded)byId('mapModule').contentWindow?.postMessage(msg,location.origin);", "if(mapLoaded)byId('mapModule').contentWindow?.postMessage(msg,location.origin);if(libraryLoaded)byId('libraryModule').contentWindow?.postMessage(msg,location.origin);")
s=s.replace("byId('mapSection').hidden=next!=='map';", "byId('mapSection').hidden=next!=='map';byId('librarySection').hidden=next!=='library';document.body.classList.toggle('library-active',next==='library');")
s=s.replace("['navMap','map']]", "['navMap','map'],['navLibrary','library']]")
s=s.replace("if(next==='map'&&!mapLoaded)", "if(next==='library'&&!libraryLoaded){libraryLoaded=true;byId('libraryModule').src='./modules/pdf-library.html';}if(next==='library')byId('libraryModule').contentWindow?.postMessage({type:'suite-library-active'},location.origin);if(next==='map'&&!mapLoaded)")
s=s.replace("next==='map'?'#map-manager'", "next==='library'?'#library':next==='map'?'#map-manager'")
s=s.replace("byId('navMap').onclick=", "byId('navLibrary').onclick=()=>navigate('library');byId('libraryModule').onload=broadcast;byId('navMap').onclick=",1)
s=s.replace("const isMap=e.source===", "if(e.origin===location.origin&&e.source===byId('libraryModule').contentWindow&&e.data?.type==='suite-library-ready'){broadcast();return;}const isMap=e.source===",1)
s=s.replace("navigate(location.hash==='#map-manager'", "navigate(location.hash==='#library'?'library':location.hash==='#map-manager'")
s=s.replace('</head>','''<style>
:root{--header:136px}.topline{padding:16px 26px}.brand b{font-weight:750;letter-spacing:1px}.brand small{color:var(--accent)}header{background:linear-gradient(115deg,var(--surface) 65%,var(--soft));box-shadow:0 8px 30px #00152b0c}.emblem{filter:drop-shadow(0 2px 9px #00275018)}.nav button{min-height:44px;border:1px solid transparent;border-radius:11px;transition:background .18s,color .18s}.nav button[aria-current=page]{border-color:color-mix(in srgb,var(--accent) 20%,transparent);box-shadow:inset 0 -2px var(--accent)}.nav button svg{color:var(--accent)}.pageintro{padding-top:8px;padding-bottom:10px}.pageintro h1{font-weight:650}.section-index{border:1px solid var(--line);border-radius:7px;padding:8px 10px;background:var(--surface)}.link-panel{border-left:3px solid #23b69b}.content{width:100%}.map-active .content{max-width:none}.map-active .suite-foot{display:none}iframe.map-module{height:calc(100dvh - var(--header));min-height:300px;background:var(--bg)}.map-active{overflow:hidden}button,select{touch-action:manipulation;min-height:44px}iframe.module{color-scheme:normal}@media(min-width:701px) and (max-width:1050px){.brand b{font-size:17px}.topline{padding:14px 20px}.nav{padding-left:20px;padding-right:20px}.nav button{flex:1;justify-content:center;font-size:11px}}@media(max-width:700px){.nav{grid-template-columns:repeat(4,minmax(0,1fr));padding:0 8px 9px;gap:4px}.nav button{flex-direction:column;gap:5px;min-height:57px;font-size:9px;border-radius:9px;line-height:1.2}.nav svg{width:20px;height:20px}.topline{padding:10px}.brand b{font-size:10px;letter-spacing:.25px}.brand small{font-size:6.5px;letter-spacing:.7px}.utilities select,.utilities button{min-height:40px}.emblem{width:33px;height:33px}.pageintro{padding:0 14px 8px}.suite-foot{padding:12px 14px}.map-active .map-module{min-height:200px}}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
</style></head>''',1)
def account_module(doc):
    # Nested circuit documents run in their own windows and need the same account namespace.
    for prefix in ['const panels=','const flightViewer=']:
        if prefix in doc:
            start=doc.index(prefix)+len(prefix)
            value,length=json.JSONDecoder().raw_decode(doc[start:])
            if isinstance(value,dict):value={key:account_module(html) for key,html in value.items()}
            elif isinstance(value,str):value=account_module(value)
            doc=doc[:start]+json.dumps(value,ensure_ascii=False).replace('<','\\u003c')+doc[start+length:]
    doc=doc.replace('localStorage','BGStorage')
    if 'id="bg-account-storage"' not in doc:doc=doc.replace('<head>','<head><script id="bg-account-storage" src="../account-storage.js"></script>',1)
    return design_assets(doc,'../')
for name in ['weight-balance.html','circuit-flying.html','map-manager.html','pdf-library.html']:
    p=r/'modules'/name
    if p.exists():p.write_text(account_module(p.read_text(encoding='utf-8')),encoding='utf-8')
s=s.replace('localStorage','BGStorage')
s=s.replace("'use strict';const balanceDocument=","window.BG_START_SUITE=()=>{\n'use strict';const balanceDocument=",1)
s=s.replace('</script></body>','};</script><script src="./account.js"></script></body>',1)
s=s.replace('<body data-theme="light">','<body data-theme="dark" class="account-locked">',1)
s=s.replace('</head>','<link rel="stylesheet" href="./account.css"><script src="./supabase-config.js"></script><script src="./account-storage.js"></script></head>',1)
# New command-deck structure: identity, central module dock, account utilities.
header=re.search(r'<header id="suiteHeader">(.*?)</header>',s,re.S).group(1)
logo=re.search(r'<img class="emblem"[^>]+>',header).group(0)
utilities=re.search(r'<div class="utilities">(.*?)</div>',header,re.S).group(1)
nav=re.search(r'<nav class="nav".*?</nav>',header,re.S).group(0)
identity='<div class="squadron-identity"><div class="squadron-seal">'+logo+'</div><div class="squadron-wordmark"><span>BORDER GUARD</span><div><strong>24</strong><b>SQUADRON<small data-copy="system">FLIGHT PREPARATION SYSTEM</small></b></div></div></div>'
new_header='<header id="suiteHeader" class="command-deck"><div class="command-main">'+identity+nav+'<div class="utilities">'+utilities+'</div></div><div class="command-rule"><span></span><i></i><span></span></div></header>'
s=re.sub(r'<header id="suiteHeader">.*?</header>',lambda _:new_header,s,count=1,flags=re.S)
# Home workspace owns navigation and aircraft settings; legacy IDs remain internal adapters.
s=s.replace("function navigate(next){section=next;", "function navigate(next){section=next;window.BG_CURRENT_SECTION=next;dispatchEvent(new CustomEvent('bg:navigate',{detail:next}));")
s=s.replace("next==='library'?'#library':next==='map'?'#map-manager':next==='circuit'?'#circuit-flying':'#weight-balance'", "next==='home'?'#home':next==='profile'?'#flight-profile':next==='library'?'#library':next==='map'?'#flight-plan':next==='circuit'?'#circuit-flying':'#weight-balance'")
s=re.sub(r"function routeHash\(\)\{.*?\}addEventListener\('hashchange',routeHash\);routeHash\(\);", "function routeHash(){navigate(location.hash==='#library'?'library':['#flight-plan','#map-manager'].includes(location.hash)?'map':location.hash==='#circuit-flying'?'circuit':location.hash==='#weight-balance'?'balance':location.hash==='#flight-profile'?'profile':'home');}window.BGNavigate=navigate;addEventListener('hashchange',routeHash);routeHash();",s)
s=s.replace('title="MAP MANAGER"','title="FLIGHT PLAN"')
s=s.replace('</head>','<link rel="stylesheet" href="./workspace.css"></head>',1)
s=s.replace('<script src="./account.js">','<script src="./workspace.js"></script><script src="./account.js">')
s=s.replace("window.BG_START_SUITE=()=>{", "window.BG_MODULE_URLS={map:'./modules/map-manager.html',balance:'./modules/weight-balance.html'};window.BG_START_SUITE=()=>{")
# The balance adapter is separate from the frozen H125 engine and injected idempotently.
balance=r/'modules/weight-balance.html'
bdoc=balance.read_text(encoding='utf-8')
bdoc=re.sub(r'<link id="balance-workspace-css"[^>]*>|<script id="balance-workspace-js"[^>]*></script>','',bdoc)
bdoc=bdoc.replace('</head>','<link id="balance-workspace-css" rel="stylesheet" href="../balance-workspace.css?v='+release+'"><script id="balance-workspace-js" defer src="../balance-workspace.js?v='+release+'"></script></head>',1)
balance.write_text(bdoc,encoding='utf-8')
s=design_assets(s,'./')
version=hashlib.sha256((r/'account.js').read_bytes()+(r/'account.css').read_bytes()+(r/'modules/map-manager.html').read_bytes()+(r/'modules/pdf-library.html').read_bytes()+(r/'suite-design.css').read_bytes()+(r/'suite-design.js').read_bytes()).hexdigest()[:12]
for asset in ['workspace.js','workspace.css','account.js','account.css','modules/weight-balance.html','modules/circuit-flying.html','account-storage.js','supabase-config.js','modules/map-manager.html','modules/pdf-library.html']:
    s=s.replace('./'+asset, './'+asset+'?v='+version+'&release='+release)
(r/'index.html').write_text(s,encoding='utf-8')
print('Integrated four-section shell')
