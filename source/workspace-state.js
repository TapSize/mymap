export const WORKSPACE_KEY='bg24-home-v1';
const number=(v,fallback=null)=>v!==null&&v!==''&&Number.isFinite(Number(v))?Number(v):fallback;
export function normalizeHome(raw={},name=''){
 const a=raw.aircraft||{},split=name.trim().split(/\s+/);
 return {version:1,profile:{firstName:String(raw.profile?.firstName??split.shift()??'').slice(0,80),lastName:String(raw.profile?.lastName??split.join(' ')).slice(0,100)},aircraft:{id:'home-aircraft',type:a.type==='airplane'?'airplane':'helicopter',registration:String(a.registration||'H125 / AS350').slice(0,80),emptyMass:number(a.emptyMass,1527.4),x:number(a.x,3.47),y:number(a.y),initialFuelKg:number(a.initialFuelKg,427)},communications:normalizeCommunications(raw.communications),selectedRouteId:String(raw.selectedRouteId||'')};
}
export function fuelMoment(m){if(!Number.isFinite(m)||m<0||m>427)return null;if(m<=420)return m*3.475;return 1459.5+(m-420)*(1484-1459.5)/7;}
export function sampleBalance(snapshot,fuel,aircraft){
 if(!snapshot||aircraft.type!=='helicopter'||!Number.isFinite(fuel)||fuel<0)return {mass:null,x:null,y:null};
 const base=snapshot.base||{},loads=snapshot.points||[];let mass=base.m,mx=Number.isFinite(base.x)?mass*base.x:NaN,my=Number.isFinite(base.y)?mass*base.y:NaN;
 for(const p of loads)if(p.on){mass+=p.m;mx+=Number.isFinite(p.mx)?p.mx:p.m*p.x;my+=Number.isFinite(p.my)?p.my:Number.isFinite(p.y)?p.m*p.y:NaN;}
 const fm=fuelMoment(fuel),total=mass+fuel;
 return {mass:Number.isFinite(total)?total:null,x:Number.isFinite(mx)&&fm!==null?(mx+fm)/total:null,y:Number.isFinite(my)?my/total:null};
}

export function applyAircraftToPlanner(state,a){if(!a)return state;state.aircraftFleet=[{id:'home-aircraft',registration:a.registration,type:a.type,speedKmh:null,flowKgH:null}];for(const r of state.routes){r.aircraftId='home-aircraft';r.initialFuelKg=a.initialFuelKg;r.fuelMode='manual';for(const p of r.points){p.fuelKg=null;p.burnMethod='hourly';}}return state;}

export function normalizeCommunications(raw){const out={};if(!raw||typeof raw!=='object')return out;for(const [key,value]of Object.entries(raw).slice(0,4000)){if(!value||typeof value!=='object')continue;out[key]=Object.fromEntries(['forwardCall','forwardFrequency','reverseCall','reverseFrequency'].map(k=>[k,String(value[k]||'').slice(0,80)]));}return out;}
