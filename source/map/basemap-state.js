// Reconcile both library sources before adding any fallback basemap.
export function syncBasemapLayers({map,builtins,records,base,mapsVisible=true,sharedBasemap=null}){
 const local=records.find(r=>r.role==='basemap'&&'custom:'+r.id===base),builtin=['standard','satellite','hybrid'].includes(base)?base:'standard';
 for(const layer of Object.values(builtins))if(map.hasLayer(layer))map.removeLayer(layer);
 if(mapsVisible&&!sharedBasemap&&!local){(builtin==='standard'?builtins.standard:builtins.satellite).addTo(map);if(builtin==='hybrid')builtins.labels.addTo(map);}
 for(const record of records.filter(r=>r.role==='basemap')){record.visible=!sharedBasemap&&record===local;if(record.visible&&mapsVisible){if(!map.hasLayer(record.layer))record.layer.addTo(map);}else if(map.hasLayer(record.layer))map.removeLayer(record.layer);}
 return {name:sharedBasemap?.name||local?.name,builtin:sharedBasemap||local?null:builtin};
}
