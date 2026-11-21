import type { CourseMosSnapshot } from './courseMos.ts';
type State={runs:CourseMosSnapshot[];pending:number;error:string;log:string|null;logs:Record<string,string>};
const empty:State={runs:[],pending:0,error:'',log:null,logs:{}},states=new Map<string,State>(),listeners=new Set<()=>void>();
export function courseMosSource(endpoint:string,payload:unknown){
 const p=payload&&typeof payload==='object'?payload as Record<string,unknown>:{},c=p.config as Record<string,unknown>|undefined;
 return endpoint+(endpoint==='/api/spice'?`:${p.id}:${p.circuit||'default'}`:endpoint==='/api/course-reference'?`:${p.kind}`:endpoint==='/api/sram-peripheral'?`:${c?.bench}`:'');
}
export const subscribeCourseMos=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn);};};
export const getCourseMos=(key:string)=>states.get(key)||empty;
function update(key:string,next:State){states.set(key,next);if(states.size>24)states.delete(states.keys().next().value!);listeners.forEach(fn=>fn());}
export function beginCourseMos(key:string){const s=getCourseMos(key);update(key,{...s,pending:s.pending+1,error:'',log:null});}
export function finishCourseMos(key:string){const s=getCourseMos(key);update(key,{...s,pending:Math.max(0,s.pending-1)});}
export function failCourseMos(key:string,error:string,log:string|null){update(key,{...getCourseMos(key),error,log});}
export function publishCourseMos(key:string,data:Record<string,unknown>){
 const snapshot=data.mosSnapshot as CourseMosSnapshot|undefined;
 if(!snapshot?.mosOperatingPoints?.length)return;
 const s=getCourseMos(key),runs=[snapshot,...s.runs.filter(r=>r.circuitKey!==snapshot.circuitKey)].slice(0,4),log=typeof data.log==='string'?data.log:null;
 update(key,{...s,runs,error:'',log,logs:Object.fromEntries(runs.map(r=>[r.circuitKey,r===snapshot?log||'':s.logs[r.circuitKey]||'']))});
}
