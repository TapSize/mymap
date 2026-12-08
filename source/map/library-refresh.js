// Batch asynchronous registry/map changes into one list refresh.
// Read the registry at paint time, after import and Leaflet events have settled.
export function createLibraryRefresh(render,request=callback=>requestAnimationFrame(callback)){
 let queued=false;
 return ()=>{if(queued)return;queued=true;request(()=>{queued=false;render();});};
}
