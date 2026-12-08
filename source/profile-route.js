export const legTitle=leg=>String(leg.from?.legName||'').trim()||`${leg.from?.name||'—'} → ${leg.to?.name||'—'}`;
export const courseText=value=>Number.isFinite(value)?String(Math.round(value)%360).padStart(3,'0')+'°':'—°';
export function miniRouteLayout(legs){const gap=300,width=Math.max(760,160+legs.length*gap);return {width,height:300,positions:Array.from({length:legs.length+1},(_,i)=>80+i*(width-160)/Math.max(1,legs.length))};}
export const aircraftPath=type=>type==='airplane'?'M23 0 -19 -7 -10 0 -19 7 Z M-3 -2 -13 -20 -3 -20 10 -2 M-3 2 -13 20 -3 20 10 2':'M-10 -6 H9 Q21 -6 21 1 Q21 9 9 9 H-10 Z M-10 1 H-28 L-33 -9 M-2 -6 V-15 M-25 -15 H25 M-10 14 H14 M-5 9 V14 M9 9 V14';
