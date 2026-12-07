export const TERRAIN_URL='https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const TERRAIN_STOPS=[[-100,[64,144,157]],[0,[68,143,99]],[100,[105,166,104]],[250,[166,187,106]],[500,[215,198,121]],[800,[203,162,104]],[1200,[168,120,85]],[1800,[133,104,91]],[2500,[191,185,176]],[4000,[245,244,240]]];
export function decodeTerrarium(r,g,b){return r*256+g+b/256-32768;}
export function normalizeTerrain(value={}){value=value&&typeof value==='object'?value:{};return {labels:value.labels===true,gradient:value.gradient===true,opacity:Number.isFinite(value.opacity)?Math.max(.05,Math.min(.85,value.opacity)):.35};}
export function sourceTile(coords,maxZoom=13){const z=Math.min(coords.z,maxZoom),scale=2**(coords.z-z),n=2**coords.z,x=((coords.x%n)+n)%n;return {z,x:Math.floor(x/scale),y:Math.floor(coords.y/scale),offsetX:(x%scale)*256/scale,offsetY:(coords.y%scale)*256/scale,size:256/scale};}
export function elevationColor(height){let lower=TERRAIN_STOPS[0];if(height<=lower[0])return lower[1];for(let i=1;i<TERRAIN_STOPS.length;i++){const upper=TERRAIN_STOPS[i];if(height<=upper[0]){const t=(height-lower[0])/(upper[0]-lower[0]);return lower[1].map((v,j)=>Math.round(v+(upper[1][j]-v)*t));}lower=upper;}return lower[1];}
export function sampleHeight(data,x,y){x=Math.max(0,Math.min(255,x));y=Math.max(0,Math.min(255,y));const a=Math.floor(x),b=Math.floor(y),c=Math.min(255,a+1),d=Math.min(255,b+1),u=x-a,v=y-b;return data[b*256+a]*(1-u)*(1-v)+data[b*256+c]*u*(1-v)+data[d*256+a]*(1-u)*v+data[d*256+c]*u*v;}

// Select real sampled high points; labels follow terrain rather than a display grid.
export function terrainSpots(data,source){
 const at=(x,y)=>sampleHeight(data,source.offsetX+x*source.size/256,source.offsetY+y*source.size/256),candidates=[],fallback=[];
 for(let y=32;y<=224;y+=8)for(let x=32;x<=224;x+=8){const height=at(x,y);if(!Number.isFinite(height)||height<=0)continue;const neighbours=[[-8,0],[8,0],[0,-8],[0,8],[-8,-8],[8,8],[-8,8],[8,-8]].map(([dx,dy])=>at(x+dx,y+dy)),prominence=height-neighbours.reduce((a,b)=>a+b,0)/8,tie=((source.x*131+source.y*71+x*17+y*37)%997)/997;
 const point={x,y,height,score:height+Math.max(0,prominence)*3+tie*.01};fallback.push(point);if(neighbours.every(value=>height>=value))candidates.push(point);}
 const pool=candidates.length?candidates:fallback,result=[];pool.sort((a,b)=>b.score-a.score);for(const p of pool){if(result.every(q=>Math.hypot(p.x-q.x,p.y-q.y)>=120))result.push({x:p.x,y:p.y,height:p.height});if(result.length>=(source.z<8?1:2))break;}return result;
}
