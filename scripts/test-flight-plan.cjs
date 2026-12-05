const assert=require('node:assert/strict'),esbuild=require('esbuild');
async function read(entry){const b=await esbuild.build({entryPoints:[entry],bundle:true,write:false,format:'cjs',platform:'node'}),m={exports:{}};new Function('module','exports',b.outputFiles[0].text)(m,m.exports);return m.exports;}
(async()=>{
 const {moveWaypoint,nearestWaypointName}=await read('source/map/flight-plan-state.js'),{normalizePlanner,calculateRoute,formatDuration,mergePlanner}=await read('source/map/route-math.js');
 const route=normalizePlanner({routes:[{id:'route_1',name:'Test',variationDeg:5,speedKmh:185.2,initialFuelKg:500,flowKgH:100,points:[{id:'a',name:'A',lat:50,lng:30,legName:'Departure',speedKmh:185.2,speedUnit:'kt',color:'#176ac8'},{id:'b',name:'B',lat:50,lng:31},{id:'c',name:'C',lat:51,lng:31}]}]}).routes[0];
 const initial=calculateRoute(route);assert.equal(initial.legs.length,2);assert(Math.abs(initial.legs[0].magneticCourse-(initial.legs[0].trueCourse-5))<1e-9);assert(Math.abs(initial.legs[0].seconds-initial.legs[0].distanceKm/185.2*3600)<1e-9);
 assert(moveWaypoint(route.points,0,2));assert.deepEqual(route.points.map(p=>p.id),['b','c','a']);assert.equal(route.points[2].legName,'Departure');assert.equal(route.points[2].speedUnit,'kt');assert(!moveWaypoint(route.points,0,-1));assert(!moveWaypoint(route.points,2,2));assert(moveWaypoint(route.points,2,0));assert.deepEqual(route.points.map(p=>p.id),['a','b','c']);
 const restored=normalizePlanner(JSON.parse(JSON.stringify({routes:[route]}))).routes[0];assert.equal(restored.points[0].legName,'Departure');assert.equal(restored.points[0].color,'#176ac8');assert.equal(restored.points[0].speedUnit,'kt');assert.equal(calculateRoute(restored).distanceKm,initial.distanceKm);
 const merged=mergePlanner({routes:[route],aircraftFleet:[]},{routes:[route]});assert.equal(merged.routes.length,2);assert.notEqual(merged.routes[0].id,merged.routes[1].id);assert.equal(merged.routes[1].points[0].legName,'Departure');
 const east=calculateRoute({...route,points:route.points.slice(0,2)}).legs[0],west=calculateRoute({...route,points:route.points.slice(0,2).reverse()}).legs[0];assert(east.trueCourse>80&&east.trueCourse<100);assert(west.trueCourse>260&&west.trueCourse<280);
 const project=p=>({x:p.lng*100,y:p.lat*100});assert.equal(nearestWaypointName({lat:50,lng:30},route.points,project).name,'A');assert.equal(nearestWaypointName({lat:48,lng:25},route.points,project),null);
 route.points.pop();assert.equal(calculateRoute(route).legs.length,1);route.points=[];assert.equal(calculateRoute(route).legs.length,0);
 assert.equal(formatDuration(0),"0'");assert.equal(formatDuration(30),"30''");
 console.log('PASS Flight Plan: reorder, canonical speed/time, forward course, magnetic variation, names/colors/units roundtrip, import collisions, snapping and undo');
})().catch(e=>{console.error(e);process.exitCode=1;});
